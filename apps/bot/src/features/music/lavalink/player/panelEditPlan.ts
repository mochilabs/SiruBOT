export type EditReason = 'button' | 'state' | 'lyric' | 'progress';

/** 수정과 수정 사이. 채널의 수정 제한(대략 5초에 5번)에 여유를 둬요. */
export const MIN_EDIT_GAP_MS = 1_250;
/** 이보다 최근에 고친 화면은 진행 시간만 바꾸려고 또 고치지 않아요. 5초 갱신이 지연돼도 걸러지지 않게 5초보다 짧아요. */
export const PROGRESS_STALE_MS = 4_000;
/** 이 안에 가사가 바뀌면 진행 시간은 그 수정에 맡겨요. */
export const PROGRESS_HOLD_MS = 2_500;
export const STATE_DEBOUNCE_MS = 300;

export interface EditPlanInput {
	reason: EditReason;
	now: number;
	/** 마지막 수정을 보내기 시작한 시각 */
	lastEditAt: number;
	/** 버튼으로 마지막에 고친 시각 */
	lastButtonAt: number;
	/** 다음 가사 수정까지 남은 시간. 가사가 없거나 쉬면 null */
	nextCueInMs: number | null;
	debounceMs?: number;
}

/** 고칠 시각. null이면 이번 부탁은 버려요. */
export function planEdit(input: EditPlanInput): number | null {
	const { reason, now, lastEditAt, lastButtonAt, nextCueInMs, debounceMs = STATE_DEBOUNCE_MS } = input;
	switch (reason) {
		case 'button':
			return Math.max(now, lastButtonAt + MIN_EDIT_GAP_MS);
		case 'lyric':
			return Math.max(now, lastEditAt + MIN_EDIT_GAP_MS);
		case 'progress':
			if (now - lastEditAt < PROGRESS_STALE_MS) return null;
			if (nextCueInMs !== null && nextCueInMs <= PROGRESS_HOLD_MS) return null;
			return now + debounceMs;
		case 'state':
			return Math.max(now + debounceMs, lastEditAt + MIN_EDIT_GAP_MS);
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
