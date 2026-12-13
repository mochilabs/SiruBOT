import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const PRIVATE_MODELS = ['userMemory', 'channelChatHistory'];
// 내용 필드를 읽거나 쓰는 Prisma 호출. count·delete·deleteMany는 내용을 다루지 않아 허용해요.
const CONTENT_METHODS = [
	'findUnique',
	'findUniqueOrThrow',
	'findFirst',
	'findFirstOrThrow',
	'findMany',
	'create',
	'createMany',
	'update',
	'updateMany',
	'upsert'
];
const DIRECT_ACCESS = new RegExp(`\\.(?:${PRIVATE_MODELS.join('|')})\\s*\\.\\s*(?:${CONTENT_METHODS.join('|')})\\s*\\(`);
const RAW_COLUMN_ACCESS = /"(?:longTerm|shortTerm|shortTermSummary|messages)"/;

function sourceFiles(dir: string): string[] {
	const out: string[] = [];
	for (const entry of readdirSync(dir)) {
		if (entry === 'node_modules' || entry === 'dist' || entry === 'generated' || entry === '.next') continue;
		const full = path.join(dir, entry);
		if (statSync(full).isDirectory()) out.push(...sourceFiles(full));
		else if (/\.(ts|tsx)$/.test(entry) && !/\.test\.tsx?$/.test(entry)) out.push(full);
	}
	return out;
}

describe('private data access guard', () => {
	it('앱은 UserMemory·ChannelChatHistory 내용을 privateData 저장소로만 읽고 써요', () => {
		const appsDir = path.join(repoRoot, 'apps');
		const offenders: string[] = [];
		for (const app of readdirSync(appsDir)) {
			const src = path.join(appsDir, app, 'src');
			try {
				statSync(src);
			} catch {
				continue;
			}
			for (const file of sourceFiles(src)) {
				const text = readFileSync(file, 'utf8');
				const directMatch = DIRECT_ACCESS.exec(text);
				if (directMatch) {
					const line = text.slice(0, directMatch.index).split('\n').length;
					offenders.push(`${path.relative(repoRoot, file)}:${line}: ${directMatch[0]}`);
				}
				if (/\$(?:query|execute)Raw/.test(text)) {
					text.split('\n').forEach((line, index) => {
						if (RAW_COLUMN_ACCESS.test(line)) {
							offenders.push(`${path.relative(repoRoot, file)}:${index + 1}: ${line.trim()}`);
						}
					});
				}
			}
		}
		expect(offenders, '@sirubot/utils/privateData의 UserMemoryStore·ChannelChatHistoryStore를 쓰세요').toEqual([]);
	});
});
