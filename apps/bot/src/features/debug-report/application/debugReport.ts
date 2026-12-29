export type DebugValue = string | number | boolean | null;
export type DebugSection = Record<string, DebugValue>;

/** 값마다 이름표를 함께 저장해서, 봇이 바뀐 뒤에도 예전 코드를 그대로 열 수 있어요. */
export interface DebugReport {
	createdAt: string;
	sections: Record<string, DebugSection>;
}

const ERROR_MAX = 200;

/** 고장 난 봇에서도 써야 해서, 못 읽은 부분만 이유를 적고 나머지는 담아요. */
async function collectSafely(collect: () => DebugSection | Promise<DebugSection>): Promise<DebugSection> {
	try {
		return await collect();
	} catch (error) {
		return { '읽지 못함': (error instanceof Error ? error.message : String(error)).trim().slice(0, ERROR_MAX) };
	}
}

export async function buildDebugReport(parts: Record<string, () => DebugSection | Promise<DebugSection>>): Promise<DebugReport> {
	const sections = await Promise.all(Object.entries(parts).map(async ([title, collect]) => [title, await collectSafely(collect)] as const));
	return { createdAt: new Date().toISOString(), sections: Object.fromEntries(sections) };
}
