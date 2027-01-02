import type { Client, Message } from 'discord.js';
import type { GuildService } from '../../../services/guildService.ts';
import type { GuildJobScheduler, ScheduledJob } from '../../../services/guildJobScheduler.ts';
import * as guildChannels from '../../../services/guildSettings/channels.ts';

export const PANEL_NOTICE_LIFETIME_MS = 10_000;
export const PANEL_NOTICE_DELETE_KIND = 'panel-notice-delete';
/** Persisted fallback so a restart inside the lifetime window cannot leave the notice behind. */
export const PANEL_NOTICE_FALLBACK_MS = 60_000;

interface PanelNoticePayload {
	channelId: string;
	messageId: string;
}

/** 재시작해도 지워지도록 예약 작업으로만 남겨요. */
export async function scheduleMessageDelete(
	scheduler: Pick<GuildJobScheduler, 'schedule'>,
	guildId: string,
	message: Pick<Message, 'id' | 'channelId'>,
	delayMs: number
): Promise<void> {
	await scheduler.schedule({
		guildId,
		kind: PANEL_NOTICE_DELETE_KIND,
		runAt: new Date(Date.now() + delayMs),
		payload: { channelId: message.channelId, messageId: message.id } satisfies PanelNoticePayload,
		createdBy: 'system'
	});
}

export async function deletePanelNoticeLater(
	guildService: GuildService,
	guildId: string,
	message: Message | null | undefined,
	scheduler: Pick<GuildJobScheduler, 'schedule' | 'cancel'> | undefined
): Promise<void> {
	if (!message?.channelId) return;
	const panelChannelId = await guildChannels.getPanelChannel(guildService, guildId).catch(() => null);
	if (panelChannelId !== message.channelId) return;

	const fallback = await scheduler
		?.schedule({
			guildId,
			kind: PANEL_NOTICE_DELETE_KIND,
			runAt: new Date(Date.now() + PANEL_NOTICE_FALLBACK_MS),
			payload: { channelId: message.channelId, messageId: message.id } satisfies PanelNoticePayload,
			createdBy: 'system'
		})
		.catch(() => null);

	setTimeout(() => {
		void message
			.delete()
			.catch(() => null)
			.then(() => (fallback ? scheduler?.cancel(fallback.id) : undefined))
			.catch(() => null);
	}, PANEL_NOTICE_LIFETIME_MS).unref?.();
}

export async function runPanelNoticeDeleteJob(client: Client, job: ScheduledJob): Promise<void> {
	const { channelId, messageId } = job.payload as unknown as PanelNoticePayload;
	if (!channelId || !messageId) return;
	const channel = await client.channels.fetch(channelId).catch(() => null);
	if (!channel?.isTextBased() || !('messages' in channel)) return;
	await channel.messages.delete(messageId).catch(() => null);
}
