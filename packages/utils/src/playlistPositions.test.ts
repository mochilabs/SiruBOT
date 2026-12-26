import { describe, expect, it } from 'vitest';
import { shiftPlaylistPositions, type PlaylistPositionClient } from './playlistPositions.ts';

/** Checks the unique key after every row in storage order, as PostgreSQL does for a non-deferrable index. */
function makeTable(positions: number[]) {
	const rows = positions.map((position, index) => ({ id: `r${index}`, position }));
	const client: PlaylistPositionClient = {
		playlistTrack: {
			async updateMany({ where, data }) {
				const targets = rows.filter((row) => row.position >= where.position.gte && row.position <= (where.position.lte ?? Infinity));
				for (const row of targets) {
					const next = row.position + data.position.increment;
					if (rows.some((other) => other !== row && other.position === next)) throw new Error(`duplicate position ${next}`);
					row.position = next;
				}
			}
		}
	};
	return { client, positions: () => rows.map((row) => row.position) };
}

describe('shiftPlaylistPositions', () => {
	it('opens a gap at the front of a range', async () => {
		const table = makeTable([0, 1, 2, -1, 4]);
		await shiftPlaylistPositions(table.client, 'p1', { from: 0, to: 2 }, 1);
		expect(table.positions()).toEqual([1, 2, 3, -1, 4]);
	});

	it('closes a gap whatever order the rows are stored in', async () => {
		const table = makeTable([4, 3, 2, 0]);
		await shiftPlaylistPositions(table.client, 'p1', { from: 2 }, -1);
		expect(table.positions()).toEqual([3, 2, 1, 0]);
	});
});
