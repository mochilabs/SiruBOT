import { currentThemePreset, emoji, formatTimeToKorean } from '@sirubot/utils';
import { AttachmentBuilder, type ContainerBuilder, type GuildMember, type RepliableInteraction, type User } from 'discord.js';
import type { LavalinkManager } from 'lavalink-client';
import type { ProfileStyle } from '../../../lib/screenIds.ts';
import { commandCode } from '../../../lib/commandMention.ts';
import { lineNumber } from '../../../lib/text.ts';
import type { DataApiClient } from '../../../services/dataApiClient.ts';
import { getZodiacFromDate, streakBadge, ZODIAC_MAP } from '../../games/index.ts';
import type { CustomPlayer } from '../../music/index.ts';
import { formatGameStatsLines, type ProfileCardData } from '../application/profileCardData.ts';
import type { UserProfileService } from '../application/userProfileService.ts';
import { findMember } from './screenPayload.ts';
import { profileCardView, profileTextView } from './views/profile.ts';

/** 카드 칸이 좁아서 가장 큰 단위 하나만 보여요. */
function cardListenText(listenMs: number): string {
	const minutes = Math.floor(listenMs / 60_000);
	return minutes >= 60 ? `${Math.floor(minutes / 60).toLocaleString('ko-KR')}시간` : `${minutes}분`;
}

function zodiacLabel(code: string): string {
	const info = ZODIAC_MAP[code];
	return info ? `${info.ko} (${info.jp})` : '알 수 없음';
}

function findNowPlayingForUser(player: CustomPlayer | undefined, targetUserId: string) {
	const current = player?.queue.current;
	if (!current) return null;
	const requesterIdOfTrack = (track: { requester?: unknown }) =>
		track.requester && typeof track.requester === 'object' ? (track.requester as { id?: string }).id : undefined;

	if (requesterIdOfTrack(current) === targetUserId) {
		return { title: current.info.title, artist: current.info.author, thumbnailUrl: current.info.artworkUrl ?? null };
	}
	const next = player?.queue.tracks.find((t) => requesterIdOfTrack(t) === targetUserId);
	if (!next) return null;
	return { title: next.info.title, artist: next.info.author ?? '', thumbnailUrl: next.info.artworkUrl ?? null };
}

function deriveStatus(observed: string | undefined) {
	if (observed === 'online' || observed === 'idle' || observed === 'dnd') return observed;
	if (observed === 'offline' || observed === 'invisible') return 'invisible';
	return null;
}

const trackText = ({ title, artist }: { title: string; artist: string }) => (artist ? `${title}, ${artist}` : title);

function buildFallbackLines(
	interaction: RepliableInteraction,
	target: User,
	member: GuildMember | null,
	data: ProfileCardData,
	showPrivate: boolean
): string[] {
	const lines = [`### ${emoji('user')} <@${target.id}> 님의 프로필`, ''];
	if (data.intro) lines.push(`> ${data.intro}`, '');

	if (data.isSelf && showPrivate) {
		if (data.birthMonth != null && data.birthDay != null) {
			lines.push(`${emoji('cake')} **생일**: ${data.birthMonth}월 ${data.birthDay}일`);
			lines.push(`${emoji('crystal_ball')} **별자리**: ${data.zodiacCode ? zodiacLabel(data.zodiacCode) : '알 수 없음'}`);
		} else {
			lines.push(`${emoji('cake')} **생일**: 미등록`);
		}
	} else if (data.zodiacCode) {
		lines.push(`${emoji('crystal_ball')} **별자리**: ${zodiacLabel(data.zodiacCode)}`);
	}

	if (data.checkinStreak > 0) {
		lines.push(`${streakBadge(data.checkinStreak)} **출석**: ${data.checkinStreak}일 연속`);
	}

	if (interaction.inCachedGuild()) {
		const createdAt = Math.floor(target.createdTimestamp / 1000);
		lines.push(`${emoji('calendar')} **계정 생성일**: <t:${createdAt}:R>`);
		if (member?.joinedTimestamp) {
			const joinedAt = Math.floor(member.joinedTimestamp / 1000);
			lines.push(`${emoji('inbox_tray')} **서버 참가일**: <t:${joinedAt}:R>`);
			const roles = member.roles.cache
				.filter((role) => role.id !== interaction.guildId)
				.sort((a, b) => b.position - a.position)
				.map((role) => `<@&${role.id}>`)
				.slice(0, 10);
			if (roles.length > 0) {
				const totalRoles = member.roles.cache.size - 1;
				lines.push(`${emoji('mask')} **역할** (${totalRoles}개): ${roles.join(', ')}${totalRoles > 10 ? ` 외 ${totalRoles - 10}개` : ''}`);
			}
			if (member.premiumSinceTimestamp) {
				lines.push(`${emoji('sparkle')} **부스터**: <t:${Math.floor(member.premiumSinceTimestamp / 1000)}:R>부터`);
			}
		}
	}

	lines.push('');
	if (data.requestedCount > 0) {
		const listen = formatTimeToKorean(Math.floor(data.listenMs / 1000));
		lines.push(
			`${emoji('music_note')} **플레이리스트**: ${data.playlistCount}개, **신청한 곡**: ${data.requestedCount}곡, **총 청취**: ${listen}${
				data.listenSampled ? ' (최근 500건 기준)' : ''
			}`
		);
	} else {
		lines.push(`${emoji('music_note')} **플레이리스트**: ${data.playlistCount}개, **신청한 곡**: 아직 없어요`);
	}
	if (data.topTracks.length > 0) {
		lines.push('', `${emoji('trophy')} **자주 신청한 곡**`);
		data.topTracks.forEach((t, i) => lines.push(`${lineNumber(i + 1)} ${trackText(t)} (${t.count}회)`));
	}
	if (data.recentTracks.length > 0) {
		lines.push('', `${emoji('clock')} **최근 신청한 곡**`);
		for (const t of data.recentTracks) {
			const at = Math.floor(t.playedAt.getTime() / 1000);
			lines.push(`- ${trackText(t)} (<t:${at}:R>)`);
		}
	}
	const gameLines = formatGameStatsLines(data.gameStats);
	if (gameLines) lines.push('', ...gameLines);

	if (data.requestedCount === 0) lines.push(`-# ${commandCode('play', '으로/로')} 첫 곡을 틀어보세요.`);
	else if (data.inGuild) lines.push('-# 음악 기록은 이 서버 기준 집계예요.');
	else lines.push('-# 음악 기록은 전체 서버 기준 집계예요.');

	return lines;
}

export interface ProfileCardOptions {
	target: User;
	style: ProfileStyle;
	/** 내 생일은 나만 보는 화면에서만 보여요. */
	showPrivate: boolean;
}

export async function renderProfileCard(
	deps: { userProfile: UserProfileService; dataApi: DataApiClient; audio?: LavalinkManager<CustomPlayer> },
	interaction: RepliableInteraction,
	{ target, style, showPrivate }: ProfileCardOptions
): Promise<{ view: ContainerBuilder; files: AttachmentBuilder[] }> {
	const data = await deps.userProfile.buildCardData(target.id, interaction.user.id, interaction.guildId);
	const member = await findMember(interaction, target.id);
	const guildJoinedAt = member?.joinedTimestamp ? new Date(member.joinedTimestamp).toISOString() : null;

	let bannerUrl: string | null = null;
	let guildTag: string | null = null;
	let guildTagBadgeUrl: string | null = null;
	try {
		const fetchedUser = await target.fetch();
		bannerUrl = fetchedUser.bannerURL({ size: 1024, extension: 'png' }) ?? null;
		const pg = fetchedUser.primaryGuild;
		if (pg?.identityEnabled && pg.tag) {
			guildTag = pg.tag;
			guildTagBadgeUrl = fetchedUser.guildTagBadgeURL({ size: 64, extension: 'png' }) ?? null;
		}
	} catch {}

	const roleChips =
		member && interaction.inCachedGuild()
			? member.roles.cache
					.filter((role) => role.id !== interaction.guildId)
					.sort((a, b) => b.position - a.position)
					.map((role) => role.name)
					.slice(0, 4)
			: [];

	const player = interaction.guildId ? deps.audio?.getPlayer(interaction.guildId) : undefined;
	const nowPlaying = findNowPlayingForUser(player, target.id);
	// presence를 관측하지 못한 멤버는 상태를 단정하지 않아요
	const derivedStatus = deriveStatus(member?.presence?.status);

	const cardPng = await deps.dataApi
		.renderProfileCard({
			preset: style,
			themePreset: currentThemePreset(),
			userId: target.id,
			displayName: target.displayName ?? target.username,
			username: target.username,
			avatarUrl: target.displayAvatarURL({ size: 256, extension: 'png' }),
			bannerUrl,
			zodiacCode: data.zodiacCode,
			zodiacKo: data.zodiacCode ? (ZODIAC_MAP[data.zodiacCode]?.ko ?? '별자리 없음') : '별자리 없음',
			zodiacJp: data.zodiacCode ? (ZODIAC_MAP[data.zodiacCode]?.jp ?? null) : null,
			birthMonth: showPrivate ? data.birthMonth : null,
			birthDay: showPrivate ? data.birthDay : null,
			playlistCount: data.playlistCount,
			requestedCount: data.requestedCount,
			listenText: cardListenText(data.listenMs),
			accountCreated: new Date(target.createdTimestamp).toISOString(),
			guildJoinedAt,
			topTracks: data.topTracks.slice(0, 3).map((t) => ({
				title: t.title.trim().slice(0, 120),
				artist: t.artist.trim().slice(0, 120),
				thumbnailUrl: t.artworkUrl ?? null
			})),
			checkinStreak: data.checkinStreak,
			status: derivedStatus ?? 'invisible',
			statusLabel: derivedStatus ? '' : '상태 알 수 없음',
			intro: data.intro,
			roleChips,
			guildTag,
			guildTagBadgeUrl,
			nowPlaying
		})
		.catch(() => null);

	if (cardPng) {
		const name = `profile-${target.id}.png`;
		return { view: profileCardView(name, target.displayName ?? target.username), files: [new AttachmentBuilder(cardPng, { name })] };
	}
	const lines = buildFallbackLines(interaction, target, member, data, showPrivate);
	return { view: profileTextView(lines, target.displayAvatarURL({ size: 256 })), files: [] };
}

export function resolveBirthdayZodiacLabel(month: number, day: number): string {
	const code = getZodiacFromDate(month, day);
	return code ? zodiacLabel(code) : '알 수 없음';
}
