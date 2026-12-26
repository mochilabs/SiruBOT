import type { Stoppable } from '../../../lib/lifecycle.ts';

const SAMPLE_EVERY_MS = 60_000;
/** 두 시간이에요. 봇을 다시 켜면 처음부터 다시 쌓아요. */
const MAX_SAMPLES = 120;

export interface VoiceServerNode {
	id: string;
	connected: boolean;
	heartBeatPing: number;
	stats?: { playingPlayers?: number; uptime?: number } | null;
}

export interface VoiceServerSample {
	at: number;
	/** 연결이 끊겼거나 아직 재지 못했으면 null이에요. */
	pingMs: number | null;
	playing: number | null;
}

export function sampleOf(node: VoiceServerNode, at = Date.now()): VoiceServerSample {
	const { connected, heartBeatPing, stats } = node;
	return {
		at,
		pingMs: connected && heartBeatPing > 0 ? Math.round(heartBeatPing) : null,
		playing: connected ? (stats?.playingPlayers ?? null) : null
	};
}

/** 음성 서버마다 1분에 한 번 상태를 적어 둬요. 음성 서버 화면의 그래프에 써요. */
export class VoiceServerHistory implements Stoppable {
	public readonly name = '음성 서버 기록';
	private readonly samples = new Map<string, VoiceServerSample[]>();
	private timer: NodeJS.Timeout | null = null;

	public constructor(private readonly getNodes: () => Iterable<VoiceServerNode>) {}

	public start(): void {
		this.timer ??= setInterval(() => this.record(), SAMPLE_EVERY_MS);
		this.timer.unref?.();
	}

	/** 지금 상태를 맨 끝에 붙여서 돌려줘요. 오래된 것부터예요. */
	public recent(node: VoiceServerNode): VoiceServerSample[] {
		return [...(this.samples.get(node.id) ?? []), sampleOf(node)];
	}

	public async stop(): Promise<void> {
		if (this.timer) clearInterval(this.timer);
		this.timer = null;
	}

	private record(): void {
		const nodes = [...this.getNodes()];
		const known = new Set(nodes.map(({ id }) => id));
		for (const id of this.samples.keys()) if (!known.has(id)) this.samples.delete(id);
		for (const node of nodes) {
			this.samples.set(node.id, [...(this.samples.get(node.id) ?? []), sampleOf(node)].slice(-MAX_SAMPLES));
		}
	}
}
