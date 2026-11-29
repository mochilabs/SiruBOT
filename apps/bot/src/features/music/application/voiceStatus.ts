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

export function formatVoiceStatus(track: VoiceStatusTrack): string {
	const text = `🎵 ${track.author} - ${track.title}`;
	return text.length > MAX_STATUS_LENGTH ? `${text.slice(0, MAX_STATUS_LENGTH - 1)}…` : text;
}

export class VoiceStatusService implements Stoppable {
	public readonly name = '음성 채널 상태';
	private readonly written = new Map<string, { channelId: string; text: string }>();
	private readonly chains = new Map<string, Promise<void>>();
	private stopped = false;

	public constructor(private readonly deps: VoiceStatusDeps) {}

	public showTrack(guildId: string, channelId: string | null | undefined, track: VoiceStatusTrack): void {
		if (!channelId) return;
		this.enqueue(guildId, () => this.write(guildId, channelId, formatVoiceStatus(track)));
	}

	public clear(guildId: string): void {
		this.enqueue(guildId, () => this.clearOwned(guildId));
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

	private async currentStatus(channelId: string): Promise<string> {
		const channel = (await this.deps.getClient().rest.get(Routes.channel(channelId))) as { status?: string | null };
		return channel.status ?? '';
	}

	private async put(channelId: string, status: string): Promise<void> {
		await this.deps.getClient().rest.put(`/channels/${channelId}/voice-status`, { body: { status } });
	}

	private async write(guildId: string, channelId: string, text: string): Promise<void> {
		const previous = this.written.get(guildId);
		if (previous?.channelId === channelId && previous.text === text) return;
		if (previous && previous.channelId !== channelId) await this.clearOwned(guildId);

		const current = await this.currentStatus(channelId);
		const ownedValue = this.written.get(guildId)?.channelId === channelId ? this.written.get(guildId)!.text : null;
		if (current !== '' && current !== ownedValue) return;
		await this.put(channelId, text);
		this.written.set(guildId, { channelId, text });
	}

	private async clearOwned(guildId: string): Promise<void> {
		const owned = this.written.get(guildId);
		if (!owned) return;
		this.written.delete(guildId);
		const current = await this.currentStatus(owned.channelId);
		if (current === owned.text) await this.put(owned.channelId, '');
	}
}
