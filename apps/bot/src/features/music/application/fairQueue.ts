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

/**
 * Goes right before the first requester who would get a second turn since this requester's last song.
 * The song playing now counts as a turn. Same idea as JMusicBot's FairQueue (docs/3rdparty.md).
 */
function fairIndex(queue: readonly (string | null)[], requester: string | null, current: string | null, pinned: number): number {
	if (requester === null) return queue.length;
	const last = queue.lastIndexOf(requester);
	const served = new Set<string>();
	if (last < 0 && current !== null && current !== requester) served.add(current);
	for (let at = last + 1; at < queue.length; at++) {
		const other = queue[at] ?? null;
		if (other === null) continue;
		if (served.has(other)) return Math.max(at, pinned);
		served.add(other);
	}
	return queue.length;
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
