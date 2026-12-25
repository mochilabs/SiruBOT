import type { LyricLine } from '@sirubot/utils/lrc';
import { wrapWords } from '../../../../lib/text.ts';
import { LYRIC_WIDTH } from '../../discord/utils/liveLyrics.ts';

export const MIN_CUE_MS = 3_000;
/** 이보다 짧은 빈 줄은 앞 가사를 그대로 둬요. */
const MIN_INTERLUDE_MS = 5_000;
const REST = '♪';

/** 한 번의 수정으로 함께 보여줄 가사 줄이에요. 비어 있으면 간주예요. */
export interface LyricCue {
	startMs: number;
	lines: string[];
}

/** 이웃한 묶음의 시작이 늘 minCueMs 이상 떨어져서, 곡마다 가사 수정 횟수의 위쪽 끝이 정해져요. */
export function buildLyricCues(lines: readonly LyricLine[], minCueMs = MIN_CUE_MS): LyricCue[] {
	const cues: LyricCue[] = [];
	lines.forEach((line, index) => {
		const last = cues.at(-1);
		const earliest = last ? last.startMs + minCueMs : -Infinity;
		if (line.text) {
			if (last && line.startMs < earliest) last.lines.push(line.text);
			else cues.push({ startMs: line.startMs, lines: [line.text] });
			return;
		}
		if (!last || last.lines.length === 0) return;
		const next = lines.slice(index + 1).find((later) => later.text);
		const startMs = Math.max(line.startMs, earliest);
		if (!next || next.startMs - startMs >= Math.max(minCueMs, MIN_INTERLUDE_MS)) cues.push({ startMs, lines: [] });
	});
	return cues;
}

/** 첫 묶음 전이면 -1. */
export function cueIndexAt(cues: readonly LyricCue[], positionMs: number): number {
	return cues.findLastIndex((cue) => cue.startMs <= positionMs);
}

const MAX_WRAPPED = { current: 6, context: 2 };
/** 줄 수를 늘 똑같이 맞추면 짧은 가사에서 빈칸이 너무 커져요. */
const MAX_BLANK = 2;

const wrapLyrics = (lines: readonly string[], width: number) => wrapWords(lines.join('\n') || REST, width, MAX_WRAPPED.current);
const wrapContext = (line: string | undefined) => wrapWords(line ?? REST, LYRIC_WIDTH.small, MAX_WRAPPED.context);

/** 가사 칸에 넣을 것이에요. 아직 찾는 중이거나 보여줄 가사가 없으면 그 상태예요. */
export type LyricSlot = PanelLyricFrame | 'searching' | 'missing';

/** 화면 폭에 맞춰 줄을 나눠 둔 가사예요. 가사가 없는 자리는 음표로 채워요. */
export interface PanelLyricFrame {
	cue: number;
	previous: string[];
	/** 비어 있으면 간주예요. 음표를 여러 줄 늘어놓지 않게 이웃한 빈 자리까지 한 줄로 합쳐서 움직이는 그림으로 보여줘요. */
	current: string[];
	/** 번역이 없는 곡과 간주에서는 null이고, 줄을 만들지 않아요. */
	translation: string[] | null;
	next: string[];
	/** 이 곡의 긴 가사와 높이를 맞추려고 아래에 비워 둘 줄이에요. 높이가 바뀌면 아래 버튼이 움직여 잘못 눌러요. */
	blank: number;
}

const rowsOf = ({ previous, current, translation, next }: PanelLyricFrame) =>
	previous.length + Math.max(1, current.length) + (translation?.length ?? 0) + next.length;

export function lyricFrame(cues: readonly LyricCue[], cue: number, translation: Record<string, string> | null, rows = 0): PanelLyricFrame {
	const current = cues[cue]?.lines ?? [];
	const before = cues[cue - 1]?.lines.at(-1);
	const after = cues[cue + 1]?.lines[0];
	const translated = translation && current.map((line) => translation[line]).filter((line) => line !== undefined && line !== '');
	const frame: PanelLyricFrame =
		current.length > 0
			? {
					cue,
					previous: wrapContext(before),
					current: wrapLyrics(current, LYRIC_WIDTH.large),
					translation: translated && wrapLyrics(translated, LYRIC_WIDTH.small),
					next: translated?.length === 0 && after === undefined ? [] : wrapContext(after),
					blank: 0
				}
			: { cue, previous: before ? wrapContext(before) : [], current: [], translation: null, next: after ? wrapContext(after) : [], blank: 0 };
	return { ...frame, blank: Math.min(MAX_BLANK, Math.max(0, rows - rowsOf(frame))) };
}

/** 이 곡의 가사가 가장 길 때의 줄 수예요. */
export function maxLyricRows(cues: readonly LyricCue[], translation: Record<string, string> | null): number {
	return Math.max(...[-1, ...cues.keys()].map((cue) => rowsOf(lyricFrame(cues, cue, translation))));
}
