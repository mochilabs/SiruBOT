import { enqueueOperation } from '@sirubot/utils';
import { BoundedMap } from '@sirubot/utils/boundedMap';
import type { ILogObj, Logger } from 'tslog';

/**
 * Per-guild serialized queue for controller sends/updates with ticket superseding.
 * Slash replies track tickets separately so an automatic send never swallows an explicit command reply.
 */
export class ControllerSendQueue {
	private readonly sendChains = new Map<string, Promise<void>>();
	private readonly latestSendTickets = new BoundedMap<string, { any: number; interaction: number }>(5_000);
	private readonly queuedSends = new Map<string, number>();
	private sendTicketSequence = 0;

	public constructor(
		private readonly logger: Logger<ILogObj>,
		private readonly getTimeoutMs: () => number
	) {}

	public nextTicket(guildId: string, forInteraction: boolean): number {
		const ticket = ++this.sendTicketSequence;
		const latest = this.latestSendTickets.get(guildId) ?? { any: 0, interaction: 0 };
		this.latestSendTickets.set(guildId, { any: ticket, interaction: forInteraction ? ticket : latest.interaction });
		return ticket;
	}

	public isSuperseded(guildId: string, ticket: number, forInteraction: boolean): boolean {
		const latest = this.latestSendTickets.get(guildId);
		if (!latest) return false;
		return forInteraction ? latest.interaction !== ticket : latest.any !== ticket;
	}

	public hasQueuedSend(guildId: string): boolean {
		return this.queuedSends.has(guildId);
	}

	public enqueueSend(guildId: string, forInteraction: boolean, operation: (ticket: number) => Promise<void>): Promise<void> {
		const ticket = this.nextTicket(guildId, forInteraction);
		this.queuedSends.set(guildId, (this.queuedSends.get(guildId) ?? 0) + 1);
		return this.enqueue(guildId, 'send', async () => {
			const remaining = (this.queuedSends.get(guildId) ?? 1) - 1;
			if (remaining > 0) this.queuedSends.set(guildId, remaining);
			else this.queuedSends.delete(guildId);
			await operation(ticket);
		});
	}

	/** A stuck Discord call (e.g. a long 429 wait) must not freeze every later controller change in the guild. */
	public enqueue(guildId: string, label: string, operation: () => Promise<void>): Promise<void> {
		return enqueueOperation(this.sendChains, guildId, () => {
			const timeoutMs = this.getTimeoutMs();
			const run = operation();
			let timer: NodeJS.Timeout | undefined;
			const timeout = new Promise<void>((resolve) => {
				timer = setTimeout(() => {
					this.logger.warn(`Controller ${label} for guild ${guildId} exceeded ${timeoutMs}ms; releasing the queue`);
					resolve();
				}, timeoutMs);
				timer.unref?.();
			});
			return Promise.race([run, timeout]).finally(() => clearTimeout(timer));
		});
	}

	public async drain(): Promise<void> {
		await Promise.allSettled([...this.sendChains.values()]);
	}
}
