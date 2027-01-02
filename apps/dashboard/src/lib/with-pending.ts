// React Compiler skips any component containing try/finally, so handlers keep the flag reset out here.
export async function withPending<T>(setPending: (pending: boolean) => void, task: () => Promise<T>): Promise<T> {
	setPending(true);
	try {
		return await task();
	} finally {
		setPending(false);
	}
}
