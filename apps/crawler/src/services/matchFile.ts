import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';

const matchesSchema = z.record(z.string(), z.object({ encoded: z.string().nullable(), until: z.number() }));
export type SavedMatches = z.infer<typeof matchesSchema>;

export interface MatchStore {
	load(): Promise<SavedMatches>;
	save(matches: SavedMatches): Promise<void>;
}

/** 재시작할 때마다 유튜브를 처음부터 다시 검색하지 않게 찾은 곡을 파일에 남겨요. */
export function createMatchFile(directory: string): MatchStore {
	const file = path.join(directory, 'chart-matches.json');
	return {
		async load() {
			const text = await readFile(file, 'utf8').catch((error: NodeJS.ErrnoException) => {
				if (error.code === 'ENOENT') return '{}';
				throw error;
			});
			return matchesSchema.parse(JSON.parse(text));
		},
		async save(matches) {
			await mkdir(directory, { recursive: true });
			// 쓰다가 꺼져도 앞서 저장한 파일이 깨지지 않게 다 쓴 뒤에 바꿔치기해요.
			await writeFile(`${file}.tmp`, JSON.stringify(matches));
			await rename(`${file}.tmp`, file);
		}
	};
}
