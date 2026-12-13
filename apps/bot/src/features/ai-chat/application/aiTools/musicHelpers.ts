import type { SearchPlatform } from 'lavalink-client';
import { VOICE_CHANNEL_REQUIRED_MESSAGE } from '@sirubot/utils';
import type { MusicToolPort } from '../../../music/index.ts';
import type { AiToolContext } from './types.ts';

export const PLATFORM_MAP: Record<string, SearchPlatform> = {
	youtube: 'ytsearch',
	spotify: 'spsearch',
	soundcloud: 'scsearch'
};

export function requireGuild(ctx: AiToolContext): string {
	if (!ctx.guildId) throw new Error('서버 채널에서만 음악을 사용할 수 있어요.');
	return ctx.guildId;
}

export function requireVoice(ctx: AiToolContext): { guildId: string; voiceChannelId: string } {
	const guildId = requireGuild(ctx);
	if (!ctx.voiceChannelId) throw new Error(VOICE_CHANNEL_REQUIRED_MESSAGE);
	return { guildId, voiceChannelId: ctx.voiceChannelId };
}

export async function requireDjOrAlone(ctx: AiToolContext, port: Pick<MusicToolPort, 'checkDJOrAlone'>): Promise<void> {
	const guildId = requireGuild(ctx);
	if (!ctx.member) throw new Error('DM에서는 음악을 제어할 수 없어요.');
	const allowed = await port.checkDJOrAlone(guildId, ctx.member);
	if (!allowed) throw new Error('이 작업은 DJ 역할을 가지고 있거나, 채널에 혼자 있을 때만 사용 가능해요.');
}

export function trackInfo(track: { info: { title?: string; author?: string; duration?: number; uri?: string; artworkUrl?: string | null } }) {
	return {
		title: track.info.title ?? '(제목 미상)',
		author: track.info.author ?? '',
		length_ms: track.info.duration ?? 0,
		url: track.info.uri ?? '',
		thumbnail: track.info.artworkUrl ?? ''
	};
}
