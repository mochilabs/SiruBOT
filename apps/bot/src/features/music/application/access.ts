import { emoji } from '@sirubot/utils';
import { AppError } from '../../../lib/appError.ts';
import { commandCode, commandLabel } from '../../../lib/commandMention.ts';
import type { Actor } from './actor.ts';

export const MUSIC_ACCESS_MESSAGES = {
	voiceRequired: () => `${emoji('volume_up')} 음성 채널에 먼저 들어가 주세요.`,
	sameVoiceRequired: (botVoiceChannelId?: string | null) =>
		`${emoji('volume_up')} 시루와 같은 음성 채널에 들어와 주세요.${botVoiceChannelId ? ` 지금은 <#${botVoiceChannelId}>에 있어요.` : ''}`,
	/** `skipping`이면 DJ가 아니어도 투표로 넘길 수 있다고 알려요. */
	djOnly: (djRoleId: string | null, options: { skipping?: boolean } = {}) =>
		[
			`${emoji('headphone')} ${djRoleId ? `<@&${djRoleId}>` : 'DJ'} 역할이 있거나 음성 채널에 혼자 있을 때만 할 수 있어요.`,
			...(options.skipping
				? [`-# 곡을 넘기고 싶다면 플레이어의 ${emoji('arrow_forward')}나 ${commandCode('skip', '으로/로')} 투표를 열 수 있어요.`]
				: [])
		].join('\n'),
	fairNextOnly: () =>
		`${emoji('headphone')} 번갈아 재생을 켠 서버에서는 서버 관리 권한이 있거나 음성 채널에 혼자 있을 때만 바로 다음에 넣을 수 있어요.`,
	noSong: () => `${emoji('music_note')} 현재 곡이 없어요. 먼저 ${commandLabel('play', '으로/로')} 곡을 추가해 주세요.`
} as const;

export interface MusicAccessDeps {
	getBotVoiceChannelId(guildId: string): string | null;
	getDjRoleId(guildId: string): Promise<string | null>;
	isFairQueueEnabled?(guildId: string): Promise<boolean>;
}

export interface AuthorizeOptions {
	dj?: boolean;
	skipping?: boolean;
	/** Putting a song first in line. */
	playNext?: boolean;
}

export interface MusicAccess {
	authorize(actor: Actor, options?: AuthorizeOptions): Promise<void>;
}

export function hasRemoteControl(actor: Pick<Actor, 'isAdministrator' | 'canManageGuild' | 'roleIds'>, djRoleId: string | null): boolean {
	if (actor.isAdministrator || actor.canManageGuild) return true;
	return djRoleId !== null && actor.roleIds.has(djRoleId);
}

export function isDjOrAlone(actor: Actor, djRoleId: string | null): boolean {
	if (!djRoleId) return true;
	if (hasRemoteControl(actor, djRoleId)) return true;
	return actor.voiceChannelId !== null && actor.humansInVoiceChannel === 1;
}

/** Without a DJ role anyone may move songs, which would undo taking turns. */
export function canPlayNext(actor: Actor, djRoleId: string | null, fairQueue: boolean): boolean {
	if (!fairQueue || djRoleId) return isDjOrAlone(actor, djRoleId);
	return hasRemoteControl(actor, djRoleId) || (actor.voiceChannelId !== null && actor.humansInVoiceChannel === 1);
}

function sharesBotVoice(actor: Pick<Actor, 'voiceChannelId'>, botVoiceChannelId: string | null): boolean {
	return actor.voiceChannelId !== null && (botVoiceChannelId === null || actor.voiceChannelId === botVoiceChannelId);
}

export function isInBotVoice(
	actor: Pick<Actor, 'isAdministrator' | 'canManageGuild' | 'roleIds' | 'voiceChannelId'>,
	botVoiceChannelId: string | null,
	djRoleId: string | null
): boolean {
	return hasRemoteControl(actor, djRoleId) || sharesBotVoice(actor, botVoiceChannelId);
}

export function canControlMusic(actor: Actor, botVoiceChannelId: string | null, djRoleId: string | null): boolean {
	return isInBotVoice(actor, botVoiceChannelId, djRoleId) && isDjOrAlone(actor, djRoleId);
}

export function canAddTracks(actor: Actor, botVoiceChannelId: string | null, djRoleId: string | null): boolean {
	if (sharesBotVoice(actor, botVoiceChannelId)) return true;
	return botVoiceChannelId !== null && hasRemoteControl(actor, djRoleId);
}

export function createMusicAccess(deps: MusicAccessDeps): MusicAccess {
	return {
		async authorize(actor, options = {}) {
			const botVoiceChannelId = deps.getBotVoiceChannelId(actor.guildId);
			const djRoleId = await deps.getDjRoleId(actor.guildId);
			if (!isInBotVoice(actor, botVoiceChannelId, djRoleId)) {
				const message = actor.voiceChannelId === null ? MUSIC_ACCESS_MESSAGES.voiceRequired() : MUSIC_ACCESS_MESSAGES.sameVoiceRequired();
				throw new AppError('forbidden', message, { ephemeral: true });
			}
			if (options.dj === false) return;
			if (options.playNext) {
				const fairQueue = (await deps.isFairQueueEnabled?.(actor.guildId)) ?? false;
				if (!canPlayNext(actor, djRoleId, fairQueue)) {
					const message = djRoleId ? MUSIC_ACCESS_MESSAGES.djOnly(djRoleId) : MUSIC_ACCESS_MESSAGES.fairNextOnly();
					throw new AppError('forbidden', message, { ephemeral: true });
				}
				return;
			}
			if (!isDjOrAlone(actor, djRoleId)) {
				throw new AppError('forbidden', MUSIC_ACCESS_MESSAGES.djOnly(djRoleId, { skipping: options.skipping }), { ephemeral: true });
			}
		}
	};
}
