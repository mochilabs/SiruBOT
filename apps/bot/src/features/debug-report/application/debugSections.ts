import type { Guild, Prisma } from '@sirubot/prisma';
import {
	EQ_BAND_FREQUENCIES_HZ,
	FILTER_TOGGLES,
	isFlatEq,
	SPATIAL_LEVELS,
	SPATIAL_SOUNDS,
	type PlayerFilterState
} from '@sirubot/utils/audioFilters';
import { readChannelToggle, resolveChannelToggle, type ChannelToggleFeature } from '@sirubot/utils/guildSettingsContract';
import { TRANSITION_STATUS_LABELS, transitionMode } from '@sirubot/utils/mixerTransition';
import { getBotModule, sanitizeDisabledModules } from '@sirubot/utils/modules';
import { formatDuration } from '@sirubot/utils/time';
import type { DebugSection } from './debugReport.ts';
import { onOff } from '../../../lib/onOff.ts';

export interface DebugPlayer {
	playing: boolean;
	paused: boolean;
	connected: boolean | undefined;
	volume: number;
	repeatMode: string;
	position: number;
	ping: { ws: number; lavalink: number };
	node: { id: string; connected: boolean };
	queue: {
		current: { info: { title: string; uri?: string | null; sourceName?: string; duration?: number; isStream?: boolean } } | null;
		tracks: readonly unknown[];
		previous: readonly unknown[];
	};
	filterState: PlayerFilterState;
	consecutiveErrors: number;
}

const listOrNull = (items: readonly string[]) => items.join(', ') || null;

function playerState({ playing, paused, queue }: DebugPlayer): string {
	if (!queue.current) return '재생할 곡 없음';
	return paused ? '일시정지' : playing ? '재생 중' : '멈춤';
}

/** 이용자가 지은 프리셋 이름은 담지 않아요. */
function eqName({ eq, eqPreset }: PlayerFilterState): string | null {
	if (!eqPreset) return isFlatEq(eq) ? null : '직접 조절';
	const name = eqPreset.kind === 'builtin' ? eqPreset.name : '내 프리셋';
	return eqPreset.modified ? `${name} (수정함)` : name;
}

function spatialName({ spatial }: PlayerFilterState): string | null {
	if (!spatial?.enabled) return null;
	const sound = SPATIAL_SOUNDS.find(({ id }) => id === spatial.sound)?.label;
	const level = SPATIAL_LEVELS.find(({ id }) => id === spatial.level)?.label;
	return `${sound}, ${level}`;
}

const eqBands = (eq: readonly number[]) => (isFlatEq(eq) ? null : eq.map((db, index) => `${EQ_BAND_FREQUENCIES_HZ[index]}Hz ${db}dB`).join(', '));

export function playbackSection(player: DebugPlayer | undefined): DebugSection {
	if (!player) return { 상태: '플레이어 없음' };
	const { queue, filterState } = player;
	const track = queue.current?.info;
	return {
		상태: playerState(player),
		곡: track?.title ?? null,
		'곡 주소': track?.uri ?? null,
		출처: track?.sourceName ?? null,
		위치: track ? (track.isStream ? '실시간 방송' : `${formatDuration(player.position)} / ${formatDuration(track.duration ?? 0)}`) : null,
		대기열: `${queue.tracks.length}곡, 지나간 곡 ${queue.previous.length}곡`,
		볼륨: player.volume,
		반복: player.repeatMode,
		필터: listOrNull(FILTER_TOGGLES.filter(({ name }) => filterState.toggles.includes(name)).map(({ label }) => label)),
		이퀄라이저: eqName(filterState),
		'이퀄라이저 값': eqBands(filterState.eq),
		'공간 음향': spatialName(filterState),
		노드: `${player.node.id}, ${player.node.connected ? '연결됨' : '끊김'}`,
		'음성 연결': player.connected ?? null,
		'음성 핑': `디스코드 ${player.ping.ws}ms, 노드 ${player.ping.lavalink}ms`,
		'이어진 오류': player.consecutiveErrors
	};
}

export function musicSettingsSection(guild: Guild): DebugSection {
	return {
		'기본 볼륨': guild.volume,
		반복: guild.repeat,
		자동재생: guild.related,
		컨트롤러: guild.enableController,
		'고정 패널 채널': guild.panelChannelId,
		'고정 패널 입력': guild.panelInputMode,
		'고정 패널 가사': guild.panelLyrics,
		'기본 음성 채널': guild.voiceChannelId,
		'DJ 역할': guild.djRoleId,
		'곡 전환': TRANSITION_STATUS_LABELS[transitionMode(guild)],
		'겹침 시간': `${guild.crossfadeMs}ms`,
		'무음 스킵': guild.silenceSkip,
		'볼륨 정규화': guild.normalizationEnabled,
		스폰서블록: listOrNull(guild.sponsorBlockSegments)
	};
}

function channelToggle(guild: Guild, feature: ChannelToggleFeature, channelId: string): string {
	const toggle = readChannelToggle(guild, feature);
	const own = toggle.enabledChannelIds.length + toggle.disabledChannelIds.length;
	return `이 채널 ${onOff(resolveChannelToggle(toggle, channelId))}, 서버 기본 ${onOff(toggle.enabled)}, 따로 정한 채널 ${own}개`;
}

export function ttsSettingsSection(guild: Guild, channelId: string): DebugSection {
	return {
		읽어주기: channelToggle(guild, 'tts', channelId),
		'읽어주기 볼륨': guild.ttsVolume,
		'읽어주는 동안 음악 볼륨': guild.ttsDuckLevel,
		'음성 안내': guild.ttsAnnounceMode,
		'들어올 때 안내': guild.ttsJoinAnnounce,
		'나갈 때 안내': guild.ttsLeaveAnnounce,
		'자동으로 들어가기': guild.ttsAutoJoin
	};
}

/** 인사말 문구와 그림은 담지 않아요. */
function greeting(value: unknown): string {
	const config = (typeof value === 'object' && value !== null ? value : {}) as { enabled?: unknown; channelId?: unknown; useImage?: unknown };
	if (config.enabled !== true) return '꺼짐';
	return `켜짐, 채널 ${typeof config.channelId === 'string' ? config.channelId : '없음'}, 그림 카드 ${onOff(config.useImage === true)}`;
}

export function serverSettingsSection(guild: Guild, channelId: string): DebugSection {
	return {
		'끈 기능': listOrNull(sanitizeDisabledModules(guild.disabledModules).map((id) => getBotModule(id).label)),
		'음악 명령어': channelToggle(guild, 'musicCommands', channelId),
		명령어: channelToggle(guild, 'commands', channelId),
		'커스텀 명령어 기호': guild.customCommandPrefix,
		'AI 채팅': channelToggle(guild, 'ai', channelId),
		'이모지 확대': channelToggle(guild, 'emojiEnlarge', channelId),
		'메시지 인용': channelToggle(guild, 'quote', channelId),
		'임베드 복구': channelToggle(guild, 'embedFix', channelId),
		'임베드 복구 사이트': listOrNull(guild.embedFixSites),
		'임베드 번역': guild.embedFixTranslateLang,
		'원본 임베드 숨김': guild.embedFixSuppressOriginal,
		항공편: channelToggle(guild, 'flight', channelId),
		카운팅: guild.countingEnabled ? guild.countingChannelId : false,
		'임시 음성': guild.jtcEnabled,
		'임시 음성 입장 채널': guild.jtcMarkerChannelId,
		'임시 음성 카테고리': guild.jtcCategoryId,
		'임시 음성 방 이름': guild.jtcTemplate,
		'임시 음성 인원': guild.jtcUserLimit === 0 ? '무제한' : guild.jtcUserLimit,
		'환영 인사': greeting(guild.welcome),
		'작별 인사': greeting(guild.goodbye),
		테마: guild.themePreset
	};
}

export const FEATURE_SETTINGS_SELECT = {
	securitySettings: true,
	ticketConfig: true,
	starboardSettings: true,
	birthdaySettings: true,
	scheduledMessageSettings: true,
	rolePanels: { select: { mode: true, channelId: true, messageId: true, _count: { select: { buttons: true } } }, orderBy: { createdAt: 'asc' } },
	customCommands: { select: { name: true, method: true }, orderBy: { name: 'asc' } }
} as const satisfies Prisma.GuildSelect;

export type FeatureSettings = Prisma.GuildGetPayload<{ select: typeof FEATURE_SETTINGS_SELECT }>;

const NAMES_SHOWN = 20;
const NOT_SET: DebugSection = { 상태: '정한 적 없음' };
const changedCount = (value: unknown) => (typeof value === 'object' && value !== null ? Object.keys(value).length : 0);

/** 서버가 고쳐 쓴 문구는 내용 대신 개수만 담아요. */
export function securitySection(settings: FeatureSettings['securitySettings']): DebugSection {
	if (!settings) return NOT_SET;
	return {
		'알림 채널': settings.alertChannelId,
		'도배 차단': settings.spamLevel,
		'도배 조치': settings.spamAction,
		'초대 링크 차단': settings.inviteFilter,
		'허니팟 채널': settings.trapChannelId,
		'허니팟 조치': settings.trapAction,
		'인증 채널': settings.gateChannelId,
		'인증 안내 글': settings.gateMessageId ? '올라감' : null,
		'인증 역할': settings.gateRoleId,
		'인증 방법': settings.gateMethod,
		'인증 최소 계정 나이': `${settings.gateMinDays}일`,
		'고친 문구': `${changedCount(settings.messages)}개`,
		'인증 페이지에서 고친 것': `${changedCount(settings.gatePage)}개`
	};
}

export function ticketSection(config: FeatureSettings['ticketConfig']): DebugSection {
	if (!config) return NOT_SET;
	return {
		켜짐: config.enabled,
		카테고리: config.categoryId,
		'기록 채널': config.logChannelId,
		'패널 채널': config.panelChannelId,
		'패널 글': config.panelMessageId ? '올라감' : null,
		'담당 역할': listOrNull(config.supportRoleIds),
		'한 사람이 열 수 있는 수': config.maxOpenPerUser
	};
}

export function communitySection(settings: FeatureSettings): DebugSection {
	const { starboardSettings: starboard, birthdaySettings: birthday, scheduledMessageSettings: announce, rolePanels, customCommands } = settings;
	const names = customCommands.map(({ name, method }) => `${name} (${method})`);
	return {
		스타보드: starboard
			? `채널 ${starboard.channelId ?? '없음'}, ${starboard.emoji} ${starboard.threshold}개부터, 내 반응 제외 ${onOff(starboard.excludeSelf)}, 연령 제한 채널 제외 ${onOff(starboard.excludeNsfw)}, 뺀 채널 ${starboard.ignoredChannelIds.length}개`
			: null,
		'생일 축하': birthday ? `${greeting(birthday.config)}, ${birthday.sendTime}, 역할 ${birthday.roleId ?? '없음'}` : null,
		'마지막 생일 축하': birthday?.lastCelebratedOn ?? null,
		'예약 공지': announce ? `최대 ${announce.maxActive}개, 간격 ${announce.minIntervalMinutes}분부터` : '기본',
		'역할 패널': listOrNull(
			rolePanels.map(
				({ mode, channelId, messageId, _count }) => `${mode} ${_count.buttons}개, 채널 ${messageId ? (channelId ?? '없음') : '안 올림'}`
			)
		),
		'커스텀 명령어':
			names.length > NAMES_SHOWN ? `${names.slice(0, NAMES_SHOWN).join(', ')} 외 ${names.length - NAMES_SHOWN}개` : listOrNull(names)
	};
}

export interface DebugConnections {
	version: string;
	shard: string;
	uptime: string;
	gatewayMs: number;
	redisReady: boolean;
	nodes: readonly { id: string; connected: boolean; pingMs: number; playing: number | null }[];
	/** 이 서버의 재생 오류와 모든 서버가 함께 쓰는 노드의 오류예요. 읽지 못했으면 null이에요. */
	errors: readonly { type: string; nodeId: string | null; count: number; minutesAgo: number }[] | null;
}

export function connectionSection(info: DebugConnections): DebugSection {
	return {
		버전: info.version,
		샤드: info.shard,
		'켜진 시간': info.uptime,
		게이트웨이: `${Math.round(info.gatewayMs)}ms`,
		Redis: info.redisReady ? '연결됨' : '끊김',
		...Object.fromEntries(
			info.nodes.map(({ id, connected, pingMs, playing }) => [
				`노드 ${id}`,
				connected ? `연결됨, ${Math.round(pingMs)}ms, 재생 ${playing ?? '모름'}` : '끊김'
			])
		),
		'최근 재생 오류': info.errors
			? listOrNull(
					info.errors.map(({ type, nodeId, count, minutesAgo }) => `${type}${nodeId ? ` ${nodeId}` : ''} ${count}번 (${minutesAgo}분 전)`)
				)
			: '읽지 못함'
	};
}
