/** background는 곡이 시작된 뒤 따로따로 도착하는 곡명, 챕터, 추천 곡, 가사처럼 급하지 않은 변화예요. */
export type EditReason = 'button' | 'state' | 'background' | 'lyric' | 'progress';

/** 연달아 누른 버튼과, 방금 고친 화면에 이어지는 가사를 한 번으로 모으는 간격이에요. */
export const MIN_EDIT_GAP_MS = 500;
/** 이보다 최근에 고친 화면은 진행 시간만 바꾸려고 또 고치지 않아요. 5초마다 오는 갱신이 조금 일러도 두 번째에는 고치게 10초보다 짧아요. */
export const PROGRESS_STALE_MS = 9_000;
/** 이 안에 가사가 바뀌면 진행 시간은 그 수정에 맡겨요. */
export const PROGRESS_HOLD_MS = 5_000;
/** 급하지 않은 변화를 쌓아 두는 시간이에요. 그 사이 다른 수정이 나가면 거기에 함께 실려요. */
export const BACKGROUND_WAIT_MS = 2_000;
export const STATE_DEBOUNCE_MS = 150;

export interface EditPlanInput {
	reason: EditReason;
	now: number;
	/** 마지막 수정을 보내기 시작한 시각 */
	lastEditAt: number;
	/** 버튼으로 마지막에 고친 시각 */
	lastButtonAt: number;
	/** 제한에 걸리지 않고 고칠 수 있는 가장 빠른 시각이에요. */
	allowedAt: number;
	/** 다음 가사 수정까지 남은 시간. 가사가 없거나 쉬면 null */
	nextCueInMs: number | null;
	debounceMs?: number;
}

/** 고칠 시각. null이면 이번 부탁은 버려요. */
export function planEdit(input: EditPlanInput): number | null {
	const { reason, now, lastEditAt, lastButtonAt, allowedAt, nextCueInMs, debounceMs = STATE_DEBOUNCE_MS } = input;
	switch (reason) {
		case 'button':
			return Math.max(now, lastButtonAt + MIN_EDIT_GAP_MS, allowedAt);
		case 'lyric':
			return Math.max(now, lastEditAt + MIN_EDIT_GAP_MS, allowedAt);
		case 'progress':
			if (now - lastEditAt < PROGRESS_STALE_MS) return null;
			if (nextCueInMs !== null && nextCueInMs <= PROGRESS_HOLD_MS) return null;
			return Math.max(now + debounceMs, allowedAt);
		case 'background':
			return Math.max(now + Math.min(nextCueInMs ?? Infinity, BACKGROUND_WAIT_MS), allowedAt);
		case 'state':
			return Math.max(now + debounceMs, allowedAt);
	}
}

/** 재 보면 디스코드는 채널마다 5번까지 몰아서 받고, 그 뒤로는 1초에 한 번씩 받아요. 둘 다 조금 여유를 둬요. */
const EDIT_BURST = 4;
const EDIT_REFILL_MS = 1_100;

/** 한 화면을 몇 번 더 고칠 수 있는지 세요. 여유가 있으면 바로 고치고, 없을 때만 기다려요. */
export class ScreenEditAllowance {
	private left = EDIT_BURST;
	private countedAt = Date.now();

	private refill(now: number): void {
		this.left = Math.min(EDIT_BURST, this.left + Math.max(0, now - this.countedAt) / EDIT_REFILL_MS);
		this.countedAt = now;
	}

	/** 저절로 고치는 수정은 사람이 누를 몫을 하나 남겨 둬요. */
	public nextAt(now: number, automatic: boolean): number {
		this.refill(now);
		const needed = automatic ? 2 : 1;
		return this.left >= needed ? now : now + Math.ceil((needed - this.left) * EDIT_REFILL_MS);
	}

	public take(now: number): void {
		this.refill(now);
		this.left -= 1;
	}
}

/** 디스코드는 봇 하나에 1초 50번까지 받아요. 고정 패널의 가사와 시간 수정은 그 절반만 써요. */
const AUTO_EDITS_PER_SECOND = 25;

export function processEditRate(shard: { shardIds: readonly number[]; shardCount: number } | undefined): number {
	if (!shard || shard.shardCount <= 0) return AUTO_EDITS_PER_SECOND;
	return Math.max(1, (AUTO_EDITS_PER_SECOND * shard.shardIds.length) / shard.shardCount);
}

/** 넘친 수정은 쌓지 않고 버려요. 다음 가사나 5초 갱신이 최신 화면을 다시 그려요. */
export class AutoEditBudget {
	private tokens: number;
	private refilledAt = Date.now();

	public constructor(private readonly perSecond: number) {
		this.tokens = perSecond;
	}

	public tryTake(): boolean {
		const now = Date.now();
		this.tokens = Math.min(this.perSecond, this.tokens + (Math.max(0, now - this.refilledAt) / 1000) * this.perSecond);
		this.refilledAt = now;
		if (this.tokens < 1) return false;
		this.tokens -= 1;
		return true;
	}
}

/** 진행 시간과 막대를 뺀 화면이에요. 달라진 것이 시간뿐인지 볼 때 써요. */
export const withoutClock = (screen: string): string => screen.replace(/-# [\d:]+ (?:<a?:pb_\w+:\d+>|[□◐■])+/u, '');
