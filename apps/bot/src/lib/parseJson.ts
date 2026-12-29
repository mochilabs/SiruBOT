/** 비었거나 깨진 글이면 null이에요. 모양은 확인하지 않아서, 봇이 직접 저장한 값에만 써요. */
export function parseJson<T>(raw: string | null): T | null {
	if (!raw) return null;
	try {
		return JSON.parse(raw) as T;
	} catch {
		return null;
	}
}
