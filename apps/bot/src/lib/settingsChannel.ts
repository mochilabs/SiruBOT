import type { BaseInteraction } from 'discord.js';

/** 스레드는 부모 채널의 설정을 따라요. */
export function settingsChannelId(channel: BaseInteraction['channel'], channelId: string): string {
	return channel?.isThread() ? (channel.parentId ?? channelId) : channelId;
}
