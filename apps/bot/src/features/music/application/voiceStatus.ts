import { Routes, type Client } from 'discord.js';
import type { AppLogger } from '../../../lib/appLogger.ts';
import type { Stoppable } from '../../../lib/lifecycle.ts';

const MAX_STATUS_LENGTH = 500;

export interface VoiceStatusDeps {
	logger: AppLogger;
	getClient: () => Client;
}

export interface VoiceStatusTrack {
	title: string;
	author: string;
}

const STATUS_PREFIX = '🎵 ';

export function formatVoiceStatus(track: VoiceStatusTrack): string {
	const chars = Array.from(`${STATUS_PREFIX}${track.author} - ${track.title}`);
	return chars.length > MAX_STATUS_LENGTH ? `${chars.slice(0, MAX_STATUS_LENGTH - 1).join('')}…` : chars.join('');
}

function isBotStatus(text: string): boolean {
	return text.startsWith(STATUS_PREFIX);
}

export class VoiceStatusService implements Stoppable {
	public readonly name = '음성 채널 상태';
	private readonly channels = new Map<string, string>();
	private readonly chains = new Map<string, Promise<void>>();
	private stopped = false;

	public constructor(private readonly deps: VoiceStatusDeps) {}

	public showTrack(guildId: string, channelId: string | null | undefined, track: VoiceStatusTrack): void {
		if (!channelId) return;
		this.enqueue(guildId, () => this.write(guildId, channelId, formatVoiceStatus(track)));
	}

	public clear(guildId: string, fallbackChannelId?: string | null): void {
		this.enqueue(guildId, () => this.clearOwned(guildId, fallbackChannelId));
	}

	public moveTo(guildId: string, channelId: string | null | undefined, track: VoiceStatusTrack | null): void {
		this.enqueue(guildId, async () => {
			const previous = this.channels.get(guildId);
			if (previous && previous !== channelId) await this.clearOwned(guildId);
			if (channelId && track) await this.write(guildId, channelId, formatVoiceStatus(track));
		});
	}

	public async stop(): Promise<void> {
		this.stopped = true;
		await Promise.all([...this.chains.values()]);
	}

	private enqueue(guildId: string, task: () => Promise<void>): void {
		if (this.stopped) return;
		const previous = this.chains.get(guildId) ?? Promise.resolve();
		const next: Promise<void> = previous
			.then(task)
			.catch((error) => {
				this.deps.logger.debug(`[voice-status] failed: ${error instanceof Error ? error.message : String(error)}`);
			})
			.finally(() => {
				if (this.chains.get(guildId) === next) this.chains.delete(guildId);
			});
		this.chains.set(guildId, next);
	}

	/** null when the response carries no `status` field: unknown is never treated as empty, so a user's status is not overwritten. */
	private async currentStatus(channelId: string): Promise<string | null> {
		const channel = (await this.deps.getClient().rest.get(Routes.channel(channelId))) as { status?: string | null };
		if (!('status' in channel)) return null;
		return channel.status ?? '';
	}

	private async put(channelId: string, status: string): Promise<void> {
		await this.deps.getClient().rest.put(`/channels/${channelId}/voice-status`, { body: { status } });
	}

	private async write(guildId: string, channelId: string, text: string): Promise<void> {
		const previousChannel = this.channels.get(guildId);
		if (previousChannel && previousChannel !== channelId) await this.clearOwned(guildId);

		const current = await this.currentStatus(channelId);
		if (current === null || (current !== '' && !isBotStatus(current))) return;
		this.channels.set(guildId, channelId);
		if (current !== text) await this.put(channelId, text);
	}

	private async clearOwned(guildId: string, fallbackChannelId?: string | null): Promise<void> {
		const channelId = this.channels.get(guildId) ?? fallbackChannelId;
		if (!channelId) return;
		const current = await this.currentStatus(channelId);
		if (current !== null && isBotStatus(current)) await this.put(channelId, '');
		this.channels.delete(guildId);
	}
}
