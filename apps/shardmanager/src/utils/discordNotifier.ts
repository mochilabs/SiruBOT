import { getLogger } from './logger.ts';
import { DiscordWebhook, type WebhookMessage } from './discordWebhook.ts';

const logger = getLogger('discordNotifier');

const Colors = {
	GREEN: 0x57f287,
	RED: 0xed4245,
	GREY: 0x95a5a6,
	YELLOW: 0xfee75c
} as const;

export const BOARD_DEBOUNCE_MS = 2_000;
/** 소켓이 잠깐 끊긴 봇은 이 안에 돌아와요. */
export const LOST_ALERT_DELAY_MS = 30_000;
/** 배포로 봇이 바뀌는 데 걸리는 시간보다 길어야 해요. */
export const RELEASED_ALERT_DELAY_MS = 120_000;
const STOP_NOTICE_TIMEOUT_MS = 5_000;
const MAX_BOARD_PROCESSES = 25;

interface ShardProcess {
	hostname?: string;
	shardIds: number[];
	readyShards: Set<number>;
}

interface Outage {
	title: string;
	startedAt: number;
	missing: Set<number>;
	announced: boolean;
	timer?: ReturnType<typeof setTimeout>;
}

/** `[0, 1, 2, 5]` → `0-2, 5` */
export function formatShards(shardIds: Iterable<number>): string {
	const ranges: [number, number][] = [];
	for (const id of [...shardIds].sort((a, b) => a - b)) {
		const last = ranges.at(-1);
		if (last && id === last[1] + 1) last[1] = id;
		else ranges.push([id, id]);
	}
	return ranges.map(([start, end]) => (start === end ? `${start}` : `${start}-${end}`)).join(', ');
}

const seconds = (ms: number) => Math.floor(ms / 1000);
const clock = (ms: number) => `<t:${seconds(ms)}:t>`;
const elapsed = (ms: number) => `<t:${seconds(ms)}:R>`;

/**
 * 평소 상태는 메시지 하나를 계속 고쳐 쓰고, 샤드가 제때 돌아오지 않을 때만 새 메시지로 알려요.
 * 디스코드는 고친 메시지를 알려주지 않으니 새 메시지는 장애와 복구에만 써요.
 */
export class DiscordNotifier {
	private readonly webhook: DiscordWebhook | null;
	private readonly processes = new Map<string, ShardProcess>();
	private readonly outages = new Set<Outage>();
	private shardCount = 0;
	private startedAt = 0;
	private stopped = false;
	private boardId: string | null = null;
	private boardTimer: ReturnType<typeof setTimeout> | null = null;
	private boardQueue: Promise<void> = Promise.resolve();

	constructor(webhookUrl?: string) {
		this.webhook = webhookUrl ? new DiscordWebhook(webhookUrl) : null;
		logger.info(this.webhook ? 'Discord webhook notifications enabled' : 'Discord webhook URL not set, notifications disabled');
	}

	public managerStarted(shardCount: number): void {
		this.shardCount = shardCount;
		this.startedAt = Date.now();
		this.scheduleBoard();
	}

	/** 봇이 끊기기 전에 불러야 매니저 종료가 샤드 장애로 보이지 않아요. */
	public async managerStopped(): Promise<void> {
		this.stopped = true;
		if (this.boardTimer) clearTimeout(this.boardTimer);
		for (const outage of this.outages) clearTimeout(outage.timer);
		this.outages.clear();

		const timeout = new Promise<void>((resolve) => setTimeout(resolve, STOP_NOTICE_TIMEOUT_MS).unref());
		await Promise.race([this.publishBoard(), timeout]);
	}

	/** `resumed`는 이미 샤드를 돌리던 봇이 다시 연결됐을 때예요. 이때는 봇이 ready를 다시 보내지 않아요. */
	public shardConnected(wsId: string, shardIds: number[], hostname?: string, resumed = false): void {
		this.detachShards(shardIds);
		this.processes.set(wsId, { hostname, shardIds, readyShards: new Set() });
		if (resumed) this.shardReady(wsId, shardIds);
		this.scheduleBoard();
	}

	public shardReady(wsId: string, shardIds: number[]): void {
		const process = this.processes.get(wsId);
		if (!process) return;
		for (const id of shardIds) process.readyShards.add(id);
		this.resolveOutages(shardIds);
		this.scheduleBoard();
	}

	/** `released`는 봇이 샤드를 내놓고 정상 종료했을 때예요. */
	public shardDisconnected(wsId: string, shardIds: number[], hostname?: string, released = false): void {
		this.processes.delete(wsId);
		if (released) {
			this.openOutage(shardIds, '비어 있음', '봇이 종료된 뒤 2분 동안 샤드를 이어받아 준비된 봇이 없어요.', RELEASED_ALERT_DELAY_MS, hostname);
		} else {
			this.openOutage(shardIds, '연결 끊김', '봇과 연결이 끊긴 뒤 30초 동안 돌아오지 않았어요.', LOST_ALERT_DELAY_MS, hostname);
		}
		this.scheduleBoard();
	}

	public shardHeartbeatTimeout(wsId: string, shardIds: number[], hostname?: string): void {
		this.processes.delete(wsId);
		this.openOutage(shardIds, '응답 없음', '봇이 1분 넘게 응답하지 않아 연결을 끊었어요.', 0, hostname);
		this.scheduleBoard();
	}

	/** 죽은 소켓이 정리되기 전에 같은 샤드가 새 연결로 넘어올 수 있어요. */
	private detachShards(shardIds: number[]): void {
		for (const [wsId, process] of this.processes) {
			process.shardIds = process.shardIds.filter((id) => !shardIds.includes(id));
			for (const id of shardIds) process.readyShards.delete(id);
			if (process.shardIds.length === 0) this.processes.delete(wsId);
		}
	}

	private openOutage(shardIds: number[], problem: string, reason: string, delayMs: number, hostname?: string): void {
		if (!this.webhook || this.stopped) return;
		const alreadyMissing = new Set([...this.outages].flatMap(({ missing }) => [...missing]));
		const missing = new Set(shardIds.filter((id) => !alreadyMissing.has(id)));
		if (missing.size === 0) return;

		const outage: Outage = { title: `샤드 ${formatShards(missing)} ${problem}`, startedAt: Date.now(), missing, announced: false };
		const announce = () => {
			outage.announced = true;
			const host = hostname ? `\n봇: \`${hostname}\`` : '';
			this.post({
				title: `🔴 ${outage.title}`,
				description: `${reason}${host}\n시작: ${clock(outage.startedAt)} (${elapsed(outage.startedAt)})`,
				color: Colors.RED
			});
		};
		this.outages.add(outage);
		if (delayMs === 0) announce();
		else outage.timer = setTimeout(announce, delayMs).unref();
	}

	private resolveOutages(shardIds: number[]): void {
		for (const outage of this.outages) {
			for (const id of shardIds) outage.missing.delete(id);
			if (outage.missing.size > 0) continue;

			clearTimeout(outage.timer);
			this.outages.delete(outage);
			if (!outage.announced) continue;
			this.post({
				title: `✅ 복구: ${outage.title}`,
				description: `${clock(outage.startedAt)}부터 ${clock(Date.now())}까지 이어졌어요.`,
				color: Colors.GREEN
			});
		}
	}

	private post(message: WebhookMessage): void {
		void this.webhook?.send(message);
	}

	private scheduleBoard(): void {
		if (!this.webhook || this.stopped || this.boardTimer || this.startedAt === 0) return;
		this.boardTimer = setTimeout(() => {
			this.boardTimer = null;
			void this.publishBoard();
		}, BOARD_DEBOUNCE_MS).unref();
	}

	private publishBoard(): Promise<void> {
		this.boardQueue = this.boardQueue.then(async () => {
			if (!this.webhook || this.startedAt === 0) return;
			const board = this.renderBoard();
			if (this.boardId && (await this.webhook.edit(this.boardId, board))) return;
			this.boardId = await this.webhook.send(board);
		});
		return this.boardQueue;
	}

	private renderBoard(): WebhookMessage {
		if (this.stopped) {
			return {
				title: '⏹️ 샤드 매니저 종료',
				description: `${clock(this.startedAt)}부터 ${clock(Date.now())}까지 실행했어요.`,
				color: Colors.GREY
			};
		}

		const processes = [...this.processes.values()];
		const readyCount = processes.reduce((sum, { readyShards }) => sum + readyShards.size, 0);
		const allReady = readyCount === this.shardCount;
		const assigned = new Set(processes.flatMap(({ shardIds }) => shardIds));
		const empty = Array.from({ length: this.shardCount }, (_, id) => id).filter((id) => !assigned.has(id));

		const lines = processes.slice(0, MAX_BOARD_PROCESSES).map(({ hostname, shardIds, readyShards }) => {
			const icon = readyShards.size === shardIds.length ? '✅' : '🔄';
			return `${icon} 샤드 ${formatShards(shardIds)}${hostname ? ` · \`${hostname}\`` : ''}`;
		});
		if (processes.length > MAX_BOARD_PROCESSES) lines.push(`외 봇 ${processes.length - MAX_BOARD_PROCESSES}개`);
		if (empty.length > 0) lines.push(`⚪ 봇을 기다리는 샤드 ${formatShards(empty)}`);
		lines.push(`매니저 시작: ${clock(this.startedAt)} (${elapsed(this.startedAt)})`);

		return {
			title: `${allReady ? '🟢' : '🟡'} 샤드 ${readyCount}/${this.shardCount} 준비됨`,
			description: lines.join('\n'),
			color: allReady ? Colors.GREEN : Colors.YELLOW
		};
	}
}
