import { describe, expect, it, vi } from 'vitest';
import { applyTrackIsrc } from './recordingMerge.ts';

function makeTx(locks: string[]) {
	return {
		$queryRaw: vi.fn(async (_strings: TemplateStringsArray, key: string) => {
			locks.push(key);
		}),
		track: {
			findUnique: vi.fn(async () => ({ recordingId: 'rec-b' })),
			update: vi.fn(async () => ({ recordingId: null }))
		},
		recording: {
			findUnique: vi.fn(async ({ where }: { where: { isrc?: string } }) =>
				where.isrc ? { id: 'rec-a', key: 'k2' } : { id: 'rec-b', key: 'k1' }
			)
		}
	};
}

describe('applyTrackIsrc', () => {
	it('락은 isrc, 정렬된 키, 정렬된 레코드 ID 순서로 한 번씩 잡아요', async () => {
		const locks: string[] = [];
		const db = { $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(makeTx(locks))) };

		await expect(applyTrackIsrc(db as never, 'track-1', 'ISRC1', 'deezer')).resolves.toBe('track-only');
		expect(locks).toEqual(['isrc:ISRC1', 'k1', 'k2', 'recording:rec-a', 'recording:rec-b']);
	});
});
