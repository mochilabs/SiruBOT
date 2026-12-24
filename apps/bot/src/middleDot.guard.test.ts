import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = fileURLToPath(new URL('../../../', import.meta.url));

/** 디스코드에 보이는 글과 카드 이미지가 나오는 곳이에요. */
const ROOTS = ['apps/bot/src', 'apps/data-api/src/renderers', 'packages/cards/src', 'packages/utils/src'];

const ALLOWED: Record<string, string> = {
	'apps/bot/src/features/games/application/ohaasaCardPayload.ts': '운세 원문을 나누는 정규식이에요',
	'apps/bot/src/discord/help/helpCatalog.ts': '새 도움말 화면으로 바뀌면 지워요',
	'apps/bot/src/discord/views/botInfo.ts': '새 도움말 화면으로 바뀌면 지워요',
	'apps/bot/src/discord/views/onboardingSetup.ts': '새 첫 안내 화면으로 바뀌면 지워요'
};

const MIDDLE_DOT = /[\u00b7\u2022\u2027\u2219\u30fb\u318d\uff65]|\\u(?:00b7|2022|2027|2219|30fb|318d|ff65)/i;

function sourceFiles(dir: string): string[] {
	return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) return sourceFiles(full);
		return /\.tsx?$/.test(entry.name) && !/\.(?:test|d)\.tsx?$/.test(entry.name) ? [full] : [];
	});
}

/** 주석은 빼고 문자열, 템플릿, JSX 글, 정규식만 봐요. */
function middleDotLines(fileName: string, text: string): number[] {
	if (!MIDDLE_DOT.test(text)) return [];
	const source = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true);
	const lines: number[] = [];
	const visit = (node: ts.Node): void => {
		const isText = ts.isLiteralExpression(node) || ts.isTemplateMiddleOrTemplateTail(node) || ts.isTemplateHead(node) || ts.isJsxText(node);
		if (isText && MIDDLE_DOT.test(node.getText(source))) lines.push(source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1);
		ts.forEachChild(node, visit);
	};
	visit(source);
	return lines;
}

describe('가운뎃점 금지', () => {
	it('문자열과 정규식은 찾고 주석은 넘어가요', () => {
		const sample = ['// 가\u00b7나', "const a = '가\u00b7나';", 'const b = `${a} \u2022 ${a}`;', 'const c = /[\u30fb]/;', "const d = '\\u00b7';"];
		expect(middleDotLines('sample.ts', sample.join('\n'))).toEqual([2, 3, 4, 5]);
	});

	it('봇이 보내는 글과 카드 이미지에 가운뎃점이 없어요. 쉼표나 줄바꿈으로 나눠 주세요', () => {
		const offenders = ROOTS.flatMap((root) => sourceFiles(path.join(REPO_ROOT, root))).flatMap((file) => {
			const name = path.relative(REPO_ROOT, file).split(path.sep).join('/');
			return name in ALLOWED ? [] : middleDotLines(file, readFileSync(file, 'utf8')).map((line) => `${name}:${line}`);
		});
		expect(offenders).toEqual([]);
	});
});
