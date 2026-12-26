import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { COMMAND_NAMES } from '@sirubot/utils/commandNames';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = fileURLToPath(new URL('../../../', import.meta.url));

const ROOTS = ['apps/bot/src', 'apps/data-api/src/renderers', 'packages/cards/src', 'packages/utils/src'];

const ALLOWED: Record<string, string> = {
	'apps/bot/src/discord/help/commandMigrationGuide.ts': '이름표에 없는 옛 명령 이름을 4주 동안 보여줘요'
};

/** 한글은 모르는 이름도 잡아요. `재생/정지` 같은 구분과 `/tts/stream` 같은 경로는 넘어가요. */
const TYPED_COMMAND = new RegExp(`(?<![\\p{L}\\p{N}_:/.<)])/(?:[가-힣]|(?:${Object.keys(COMMAND_NAMES).join('|')})(?![A-Za-z0-9_/-]))`, 'u');

function sourceFiles(dir: string): string[] {
	return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) return sourceFiles(full);
		return /\.tsx?$/.test(entry.name) && !/\.(?:test|testing|d)\.tsx?$/.test(entry.name) ? [full] : [];
	});
}

function textOf(node: ts.Node): string | null {
	if (ts.isRegularExpressionLiteral(node)) return node.text.slice(1, node.text.lastIndexOf('/')).replaceAll('\\/', '/');
	if (ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddleOrTemplateTail(node) || ts.isJsxText(node)) return node.text;
	return null;
}

/** 주석은 빼고 문자열, 템플릿, JSX 글, 정규식만 봐요. */
function typedCommandLines(fileName: string, text: string): number[] {
	const source = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true);
	const lines: number[] = [];
	const visit = (node: ts.Node): void => {
		if (TYPED_COMMAND.test(textOf(node) ?? '')) lines.push(source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1);
		ts.forEachChild(node, visit);
	};
	visit(source);
	return lines;
}

describe('명령 이름 직접 쓰기 금지', () => {
	it.each([
		"'/tts 설정에서 바꿔 주세요.'",
		"'먼저 /재생으로 곡을 추가해 주세요.'",
		"'이름표에 없는 `/티켓 패널`도 잡아요'",
		'`${x} \\`/재생\\`으로 틀어요`',
		"'Use /music resume to continue.'",
		'/^먼저 \\/재생으로 추가해 주세요$/'
	])('찾아요: %s', (literal) => {
		expect(typedCommandLines('sample.ts', `const text = ${literal};`)).toEqual([1]);
	});

	it.each([
		"''; // /tts 설정",
		"'문의 방법/티켓 설정과 재생/정지, 이동(탐색)/셔플'",
		"'/tts/stream/abcdef0123456789'",
		"'https://siru.example/play'",
		"commandCode('play', '으로/로')",
		'/\\/tts\\/stream\\/[0-9a-f]+/'
	])('넘어가요: %s', (literal) => {
		expect(typedCommandLines('sample.ts', `const text = ${literal};`)).toEqual([]);
	});

	it('사용자에게 보이는 글에 명령 이름을 직접 쓰지 않아요 (lib/commandMention.ts를 써 주세요)', () => {
		const offenders = ROOTS.flatMap((root) => sourceFiles(path.join(REPO_ROOT, root))).flatMap((file) => {
			const name = path.relative(REPO_ROOT, file).split(path.sep).join('/');
			return name in ALLOWED ? [] : typedCommandLines(file, readFileSync(file, 'utf8')).map((line) => `${name}:${line}`);
		});
		expect(offenders).toEqual([]);
	});
});
