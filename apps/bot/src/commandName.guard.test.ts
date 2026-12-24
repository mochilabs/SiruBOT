import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const SRC_ROOT = path.dirname(fileURLToPath(import.meta.url));

const ALLOWED: Record<string, string> = {
	'lib/commandMention.ts': '명령 이름을 한곳에 모아 두는 표예요',
	'discord/help/commandMigrationGuide.ts': '명령어 교체 뒤 4주 동안만 두는 바뀐 명령 안내표예요'
};

/**
 * 단어 뒤에 바로 붙는 슬래시(`문의 방법/티켓`, `재생/정지`)나 URL 경로(`/tts/stream/...`)는 빼고,
 * 사용자 안내 문자열에 직접 적은 슬래시 명령 이름만 잡아요.
 */
const LITERAL_COMMAND =
	/(?<![A-Za-z0-9가-힣_:/])\/(?:재생|음악|건너뛰기|정지|대기열|플레이리스트|즐겨찾기|현재곡|말하기|tts|프로필|출석|오하아사|운세|게임|주사위|가위바위보|숫자맞히기|아바타|날씨|택배|이모지만들기|이모지|도움말|개인정보|설정|나눔|공지|청소|티켓|역할패널|핑|정보|초대|개발|노드|샤드|리로드|결산|실행|채팅|play|music|nowplaying|skip|stop|queue|playlist|favorites|say|profile|checkin|horoscope|ohaasa|game|dice|rps|guess|avatar|weather|delivery|emojimaker|help|privacy|settings|giveaway|announce|purge|ticket|rolepanel|ping|info|invite|dev)(?![A-Za-z0-9_/-])/i;

function sourceFiles(dir: string): string[] {
	return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) return sourceFiles(full);
		return /\.tsx?$/.test(entry.name) && !/\.(?:test|spec|d|testing)\.tsx?$/.test(entry.name) ? [full] : [];
	});
}

/** 주석과 import/export 경로는 빼고 문자열·템플릿 리터럴만 검사해요. */
function literalCommandLines(fileName: string, text: string): number[] {
	if (!LITERAL_COMMAND.test(text)) return [];
	const source = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true);
	const lines: number[] = [];
	const visit = (node: ts.Node): void => {
		const isString =
			ts.isStringLiteral(node) ||
			ts.isNoSubstitutionTemplateLiteral(node) ||
			ts.isTemplateHead(node) ||
			ts.isTemplateMiddle(node) ||
			ts.isTemplateTail(node);
		if (isString) {
			const isModulePath = Boolean(node.parent && (ts.isImportDeclaration(node.parent) || ts.isExportDeclaration(node.parent)));
			if (!isModulePath && LITERAL_COMMAND.test(node.text)) {
				lines.push(source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1);
			}
		}
		ts.forEachChild(node, visit);
	};
	visit(source);
	return lines;
}

describe('명령 이름 직접 쓰기 금지', () => {
	it('사용자 문자열 속 슬래시 명령은 잡고 주석, 슬래시 구분, URL 경로는 넘어가요', () => {
		const sample = [
			'// /tts 설정 주석',
			"const a = '/tts 설정에서 바꿔 주세요.';",
			'const b = `${x} \\`/재생\\`으로 틀어요`;',
			"const c = '문의 방법/티켓 설정과 재생/정지';",
			"const d = '/tts/stream/abcdef0123456789';",
			"const e = 'Use /music resume to continue.';"
		];
		expect(literalCommandLines('sample.ts', sample.join('\n'))).toEqual([2, 3, 6]);
	});

	it('봇 코드의 사용자 문자열에 슬래시 명령 이름을 직접 쓰지 않아요 (lib/commandMention.ts를 써 주세요)', () => {
		const offenders = sourceFiles(SRC_ROOT).flatMap((file) => {
			const rel = path.relative(SRC_ROOT, file).split(path.sep).join('/');
			return rel in ALLOWED ? [] : literalCommandLines(file, readFileSync(file, 'utf8')).map((line) => `${rel}:${line}`);
		});
		expect(offenders).toEqual([]);
	});
});
