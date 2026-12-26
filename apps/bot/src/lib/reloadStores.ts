interface ReloadablePiece {
	readonly location: { readonly name: string; readonly virtual: boolean };
	reload(): Promise<void>;
}

interface ReloadableStore {
	readonly name: string;
	values(): Iterable<ReloadablePiece>;
}

export interface StoreReloadResult {
	storeName: string;
	total: number;
	failed: string[];
}

export async function reloadStores(
	stores: Iterable<ReloadableStore>,
	onError: (storeName: string, pieceName: string, error: unknown) => void
): Promise<StoreReloadResult[]> {
	const results: StoreReloadResult[] = [];
	for (const store of stores) {
		// reload()는 조각을 지웠다가 맨 뒤에 다시 넣어서, 복사본을 돌지 않으면 끝나지 않아요.
		const pieces = [...store.values()].filter((piece) => !piece.location.virtual);
		const failed: string[] = [];
		for (const piece of pieces) {
			try {
				await piece.reload();
			} catch (error) {
				failed.push(piece.location.name);
				onError(store.name, piece.location.name, error);
			}
		}
		results.push({ storeName: store.name, total: pieces.length, failed });
	}
	return results;
}
