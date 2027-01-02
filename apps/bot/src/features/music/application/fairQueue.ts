export type QueuePlacement = 'end' | 'next';

export interface ArrangeQueueOptions<T> {
	fair: boolean;
	placement: QueuePlacement;
	/** null is a track nobody asked for (recommendation, TTS clip), which takes no turn. */
	requesterOf(track: T): string | null;
	currentRequester: string | null;
	/** Tracks at the head the music server already took, so nothing can go in front of them. */
	pinned: number;
}

/** The song playing now counts as its requester's first turn. */
function fairIndex(queue: readonly (string | null)[], requester: string | null, current: string | null, pinned: number): number {
	const taken = new Map<string, number>(current === null ? [] : [[current, 1]]);
	const turns = queue.map((id) => {
		if (id === null) return 0;
		const turn = (taken.get(id) ?? 0) + 1;
		taken.set(id, turn);
		return turn;
	});
	if (requester === null) return queue.length;
	const turn = (taken.get(requester) ?? 0) + 1;
	const from = Math.max(pinned, queue.lastIndexOf(requester) + 1);
	const index = turns.findIndex((other, at) => at >= from && other > turn);
	return index < 0 ? queue.length : index;
}

export function arrangeQueue<T>(existing: readonly T[], added: readonly T[], options: ArrangeQueueOptions<T>): T[] {
	const { fair, placement, requesterOf, currentRequester, pinned } = options;
	if (placement === 'next') return [...existing.slice(0, pinned), ...added, ...existing.slice(pinned)];
	const queue = [...existing];
	for (const track of added) {
		const index = fair ? fairIndex(queue.map(requesterOf), requesterOf(track), currentRequester, pinned) : queue.length;
		queue.splice(index, 0, track);
	}
	return queue;
}
