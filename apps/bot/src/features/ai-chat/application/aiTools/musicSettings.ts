import { MUSIC_VOLUME_MAX, MUSIC_VOLUME_MIN } from '@sirubot/utils/playerLimits';
import { isRepeatMode, REPEAT_MODES } from '@sirubot/utils/guildSettingsContract';
import type { MusicToolPort } from '../../../music/index.ts';
import type { TtsAnnounceMode } from '../../../../services/guildSettings/playback.ts';
import { memberPermissionPort } from '../../../../lib/discordPorts.ts';
import type { AiToolDeps } from './deps.ts';
import type { AiTool, AiToolContext } from './types.ts';
import { musicActor, withAppError } from './musicControlBridge.ts';
import { describeSettingLines } from './summary.ts';

const MUSIC_SETTING_LABELS: Record<string, string> = {
	volume: '기본 볼륨',
	repeat: '반복 모드',
	autoplay: '자동재생',
	silence_skip: '무음 스킵',
	crossfade_enabled: '크로스페이드',
	crossfade_duration_seconds: '크로스페이드 길이(초)',
	normalization: '볼륨 정규화',
	announce_mode: '음성 안내',
	controller: '컨트롤러 카드',
	sponsorblock: '스폰서블록'
};

function requireGuild(ctx: AiToolContext): string {
	if (!ctx.guildId) throw new Error('서버 채널에서만 음악 설정을 사용할 수 있어요.');
	return ctx.guildId;
}

function checkMemberManageGuild(ctx: AiToolContext, port: Pick<MusicToolPort, 'checkManageGuild'>): boolean {
	if (!ctx.member) return false;
	try {
		return port.checkManageGuild(ctx.member);
	} catch {
		return false;
	}
}

export function createMusicSettingsTools(
	deps: Pick<AiToolDeps, 'guildService' | 'settings' | 'mixerService' | 'sponsorBlock' | 'musicPort' | 'getMusic' | 'getAudio'>
): AiTool[] {
	/** Unlike playback control, a guild without a DJ role does not open its saved settings to everyone. */
	async function hasConfiguredDJRole(guildId: string, ctx: AiToolContext): Promise<boolean> {
		if (!ctx.member) return false;
		const djRoleId = await deps.settings.getDJRole(guildId).catch(() => null);
		return djRoleId !== null && memberPermissionPort(ctx.member).hasRole(djRoleId);
	}

	async function requireMusicSettingsPermission(ctx: AiToolContext): Promise<void> {
		const guildId = requireGuild(ctx);
		if (!ctx.member) throw new Error('사용자 권한을 확인할 수 없어요.');
		const isManager = checkMemberManageGuild(ctx, deps.musicPort);
		const isDj = await hasConfiguredDJRole(guildId, ctx);
		if (!isManager && !isDj) {
			throw new Error('음악 설정을 변경할 권한이 없어요. 서버에 설정된 DJ 역할 또는 서버 관리 권한이 필요해요.');
		}
	}

	const musicSettingsGetTool: AiTool = {
		name: 'music_settings_get',
		effect: 'read',
		description:
			'현재 서버의 음악 재생 설정(기본 볼륨, 반복 모드, 추천곡 자동재생, 무음 스킵, 크로스페이드, 음량 평준화, 곡 안내 낭독 모드, 컨트롤러 카드 표시 여부, 스폰서블록 건너뛰기)을 조회해요. 모든 사용자가 조회할 수 있어요.',
		properties: {},
		required: [],
		statusIcon: 'music_note',
		status: '음악 설정을 보고 있어요…',
		execute: async (_args, ctx) => {
			const guildId = requireGuild(ctx);
			const [volume, repeat, autoplay, mixerSettings, announceMode, controllerEnabled, guild] = await Promise.all([
				deps.settings.getVolume(guildId),
				deps.settings.getRepeat(guildId),
				deps.settings.getRelated(guildId),
				deps.settings.getMixerSettings(guildId),
				deps.settings.getTtsAnnounceMode(guildId),
				deps.settings.getEnableController(guildId),
				deps.guildService.getGuild(guildId)
			]);

			const player = deps.getAudio()?.getPlayer?.(guildId);

			return JSON.stringify({
				status: 'ok',
				volume,
				repeat,
				autoplay,
				silence_skip: mixerSettings.silenceSkip,
				crossfade: {
					enabled: mixerSettings.crossfadeEnabled,
					duration_seconds: mixerSettings.crossfadeMs / 1000
				},
				normalization: mixerSettings.normalizationEnabled,
				announce_mode: announceMode,
				controller: controllerEnabled,
				sponsorblock: {
					enabled: (guild.sponsorBlockSegments ?? []).length > 0,
					segments: guild.sponsorBlockSegments ?? []
				},
				is_playing: Boolean(player?.playing)
			});
		}
	};

	const musicSettingsSetTool: AiTool = {
		name: 'music_settings_set',
		effect: 'settings',
		description:
			'서버의 음악 재생 설정을 변경해요. 서버에 설정된 DJ 역할 또는 서버 관리 권한이 필요해요. ' +
			'지정한 항목만 변경돼요. 볼륨, 반복(off|track|queue), 연관재생(autoplay), 무음 스킵(silence_skip), 크로스페이드(crossfade_enabled, crossfade_duration_seconds), ' +
			'음량 평준화(normalization), 곡 안내 낭독(announce_mode: sequential|parallel|interrupt), 컨트롤러(controller), 스폰서블록(sponsorblock).',
		properties: {
			volume: {
				type: 'integer',
				description: '서버 기본 볼륨 (0~150)'
			},
			repeat: {
				type: 'string',
				enum: [...REPEAT_MODES],
				description: '반복 재생 모드 (off: 끄기, track: 한 곡 반복, queue: 전체 반복)'
			},
			autoplay: {
				type: 'boolean',
				description: '대기열 종료 시 유튜브 추천곡 자동 재생(연관 재생) 활성화 여부'
			},
			silence_skip: {
				type: 'boolean',
				description: '곡 앞뒤 무음 구간 건너뛰기(무음 스킵) 활성화 여부'
			},
			crossfade_enabled: {
				type: 'boolean',
				description: '곡 전환 크로스페이드 활성화 여부'
			},
			crossfade_duration_seconds: {
				type: 'number',
				description: '크로스페이드 지속 시간 (초 단위, 1~10초)'
			},
			normalization: {
				type: 'boolean',
				description: '음량 평준화(오디오 노멀라이제이션) 활성화 여부'
			},
			announce_mode: {
				type: 'string',
				enum: ['sequential', 'parallel', 'interrupt'],
				description: '곡 시작 TTS 안내 모드 (sequential: 곡 전 순차 안내, parallel: 재생과 동시 낭독, interrupt: 최신 안내만 낭독)'
			},
			controller: {
				type: 'boolean',
				description: '곡 재생 시 컨트롤러 카드(버튼 UI) 메시지 전송 여부 (고정 패널에는 적용되지 않고 항상 표시돼요)'
			},
			sponsorblock: {
				type: 'boolean',
				description: '유튜브 스폰서/광고 구간 건너뛰기 활성화 여부'
			}
		},
		required: [],
		summarize: (args) => `서버 음악 설정 변경\n${describeSettingLines(args, MUSIC_SETTING_LABELS)}`,
		statusIcon: 'music_note',
		status: '음악 설정을 바꾸고 있어요…',
		execute: async (args, ctx) => {
			const guildId = requireGuild(ctx);
			// 볼륨·반복은 재생 중인 플레이어가 있으면 듣는 사람에게 바로 영향을 주므로 공용 유스케이스(재생 제어 정책)가 인가해요.
			// 플레이어가 없으면 저장된 기본값만 바꾸는 것이라 다른 설정 항목처럼 설정 권한(서버 관리자 또는 DJ 역할)을 요구해요.
			const settingKeys = Object.keys(args).filter((key) => args[key] !== undefined && args[key] !== null);
			const hasPlayer = Boolean(deps.getAudio()?.getPlayer?.(guildId));
			if (!hasPlayer || settingKeys.some((key) => key !== 'volume' && key !== 'repeat')) await requireMusicSettingsPermission(ctx);

			const updated: Record<string, unknown> = {};

			if (args.volume !== undefined && args.volume !== null) {
				const volume = Math.round(Number(args.volume));
				if (hasPlayer) {
					updated.volume = (await withAppError(() => deps.getMusic().setVolume(musicActor(ctx, deps.musicPort), volume))).volume;
				} else {
					if (!Number.isInteger(volume) || volume < MUSIC_VOLUME_MIN || volume > MUSIC_VOLUME_MAX) {
						throw new Error(`노래 볼륨은 ${MUSIC_VOLUME_MIN}부터 ${MUSIC_VOLUME_MAX}까지 설정할 수 있어요.`);
					}
					updated.volume = (await deps.settings.updateVolume(guildId, volume)).volume;
				}
			}

			if (args.repeat !== undefined && args.repeat !== null) {
				const repeat = String(args.repeat);
				if (hasPlayer) {
					updated.repeat = (await withAppError(() => deps.getMusic().setRepeat(musicActor(ctx, deps.musicPort), repeat))).mode;
				} else {
					if (!isRepeatMode(repeat)) throw new Error('반복 모드 값이 올바르지 않아요.');
					updated.repeat = await deps.settings.setRepeat(guildId, repeat);
				}
			}

			if (args.autoplay !== undefined && args.autoplay !== null) {
				const autoplay = Boolean(args.autoplay);
				const updatedAutoplay = await deps.settings.setRelated(guildId, autoplay);
				if (updatedAutoplay) {
					const player = deps.getAudio()?.getPlayer?.(guildId);
					const currentTrack = player?.queue?.current;
					if (player?.playing && currentTrack && player.queue.tracks.length === 0) {
						void deps.musicPort.queueRelatedUpfront(player, currentTrack).catch(() => null);
					}
				}
				updated.autoplay = updatedAutoplay;
			}

			if (args.silence_skip !== undefined && args.silence_skip !== null) {
				const silenceSkip = Boolean(args.silence_skip);
				await deps.settings.setSilenceSkip(guildId, silenceSkip);
				const player = deps.getAudio()?.getPlayer?.(guildId);
				if (player) await deps.mixerService?.setSilence?.(player, silenceSkip).catch(() => null);
				updated.silence_skip = silenceSkip;
			}

			if (args.crossfade_enabled !== undefined || args.crossfade_duration_seconds !== undefined) {
				const currentMixer = await deps.settings.getMixerSettings(guildId);
				const enabled = args.crossfade_enabled !== undefined ? Boolean(args.crossfade_enabled) : currentMixer.crossfadeEnabled;
				const durationMs =
					args.crossfade_duration_seconds !== undefined ? Math.round(Number(args.crossfade_duration_seconds) * 1000) : undefined;
				if (durationMs !== undefined && (durationMs < 1000 || durationMs > 10000)) {
					throw new Error('크로스페이드 지속 시간은 1초에서 10초 사이여야 해요.');
				}
				const saved = await deps.settings.setCrossfade(guildId, enabled, durationMs);
				const player = deps.getAudio()?.getPlayer?.(guildId);
				if (player) {
					await deps.mixerService?.setCrossfade?.(player, saved.crossfadeEnabled, saved.crossfadeMs).catch(() => null);
				}
				updated.crossfade = {
					enabled: saved.crossfadeEnabled,
					duration_seconds: saved.crossfadeMs / 1000
				};
			}

			if (args.normalization !== undefined && args.normalization !== null) {
				const normalization = Boolean(args.normalization);
				await deps.settings.setNormalization(guildId, normalization);
				const player = deps.getAudio()?.getPlayer?.(guildId);
				if (player) {
					await deps.mixerService?.setNormalization?.(player, normalization).catch(() => null);
				}
				updated.normalization = normalization;
			}

			if (args.announce_mode !== undefined && args.announce_mode !== null) {
				const mode = String(args.announce_mode);
				if (!['sequential', 'parallel', 'interrupt'].includes(mode)) {
					throw new Error('곡 안내 모드는 sequential, parallel, interrupt 중 하나여야 해요.');
				}
				const savedMode = await deps.settings.setTtsAnnounceMode(guildId, mode as TtsAnnounceMode);
				updated.announce_mode = savedMode;
			}

			if (args.controller !== undefined && args.controller !== null) {
				const controller = Boolean(args.controller);
				await deps.settings.setEnableController(guildId, controller);
				updated.controller = controller;
			}

			if (args.sponsorblock !== undefined && args.sponsorblock !== null) {
				const sponsorblock = Boolean(args.sponsorblock);
				const segments = sponsorblock ? ['sponsor', 'selfpromo'] : [];
				await deps.settings.setSponsorBlockSegments(guildId, segments);
				const player = deps.getAudio()?.players?.get(guildId);
				if (player) deps.sponsorBlock.refreshSettings(player);
				updated.sponsorblock = sponsorblock;
			}

			if (Object.keys(updated).length === 0) {
				throw new Error('변경할 음악 설정 항목이 지정되지 않았어요.');
			}

			return JSON.stringify({
				status: 'ok',
				updated
			});
		}
	};

	return [musicSettingsGetTool, musicSettingsSetTool];
}
