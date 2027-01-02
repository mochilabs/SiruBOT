export interface PlaylistPositionClient {
	playlistTrack: {
		updateMany(args: {
			where: { playlistId: string; position: { gte: number; lte?: number } };
			data: { position: { increment: number } };
		}): PromiseLike<unknown>;
	};
}

/** Above every real position, so parked rows never meet the rows that stay. */
const PARKING_OFFSET = 1_000_000;

/**
 * Moves the rows at `from`..`to` (inclusive, open-ended without `to`) by `by`.
 * PostgreSQL checks the (playlistId, position) unique index row by row, so shifting in one update fails whenever a row
 * lands on a neighbour that has not moved yet. Call it inside a transaction that holds the `playlist:<id>` lock.
 */
export async function shiftPlaylistPositions(
	tx: PlaylistPositionClient,
	playlistId: string,
	range: { from: number; to?: number },
	by: number
): Promise<void> {
	await tx.playlistTrack.updateMany({
		where: { playlistId, position: { gte: range.from, ...(range.to === undefined ? {} : { lte: range.to }) } },
		data: { position: { increment: PARKING_OFFSET } }
	});
	await tx.playlistTrack.updateMany({
		where: { playlistId, position: { gte: PARKING_OFFSET } },
		data: { position: { increment: by - PARKING_OFFSET } }
	});
}
