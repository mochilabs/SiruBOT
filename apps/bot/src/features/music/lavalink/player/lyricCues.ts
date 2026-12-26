import type { LyricLine } from '@sirubot/utils/lrc';
import { wrapWords } from '../../../../lib/text.ts';
import { LYRIC_WIDTH } from '../../discord/utils/liveLyrics.ts';

/** 다음 줄이 이만큼 뒤에 오면 한 줄씩 보여줘요. 디스코드가 이어서 받는 1초 한 번보다 느려서 버튼을 누를 몫이 남아요. */
export const MIN_CUE_MS = 1_600;
/** 랩처럼 줄이 더 촘촘한 곳은 읽기 전에 넘어가서, 이 동안의 줄을 함께 보여줘요. */
export const DENSE_CUE_MS = 3_000;
/** 이보다 짧은 빈 줄은 앞 가사를 그대로 둬요. */
const MIN_INTERLUDE_MS = 5_000;
const REST = '♪';

/** 한 번의 수정으로 함께 보여줄 가사 줄이에요. 비어 있으면 간주예요. */
export interface LyricCue {
	startMs: number;
	lines: string[];
}

const isDense = (line: LyricLine, next: LyricLine) => next.startMs - line.startMs < MIN_CUE_MS;

/** 이웃한 묶음의 시작이 늘 MIN_CUE_MS 이상 떨어져서, 곡마다 가사 수정 횟수의 위쪽 끝이 정해져요. */
export function buildLyricCues(lines: readonly LyricLine[]): LyricCue[] {
	const sung = lines.filter((line) => line.text);
	const cues: LyricCue[] = [];
	let index = 0;
	while (index < sung.length) {
		const cue: LyricCue = { startMs: sung[index]!.startMs, lines: [sung[index]!.text] };
		index++;
		while (index < sung.length && isDense(sung[index - 1]!, sung[index]!) && sung[index]!.startMs < cue.startMs + DENSE_CUE_MS) {
			cue.lines.push(sung[index++]!.text);
		}
		cues.push(cue);
	}
	return withInterludes(cues, lines);
}

/** 가사가 끝났다고 적힌 빈 줄 뒤로 오래 비면 간주를 끼워요. */
function withInterludes(cues: readonly LyricCue[], lines: readonly LyricLine[]): LyricCue[] {
	return cues.flatMap((cue, index) => {
		const next = cues[index + 1];
		const lastSungMs = lines.findLast((line) => line.text && line.startMs < (next?.startMs ?? Infinity))?.startMs ?? cue.startMs;
		const rest = lines.find((line) => !line.text && line.startMs >= lastSungMs && line.startMs < (next?.startMs ?? Infinity));
		if (!rest) return [cue];
		const startMs = Math.max(rest.startMs, cue.startMs + MIN_CUE_MS);
		return !next || next.startMs - startMs >= MIN_INTERLUDE_MS ? [cue, { startMs, lines: [] }] : [cue];
	});
}

/** 첫 묶음 전이면 -1. */
export function cueIndexAt(cues: readonly LyricCue[], positionMs: number): number {
	return cues.findLastIndex((cue) => cue.startMs <= positionMs);
}

const MAX_WRAPPED = { current: 6, context: 2 };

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
}

export function lyricFrame(cues: readonly LyricCue[], cue: number, translation: Record<string, string> | null): PanelLyricFrame {
	const current = cues[cue]?.lines ?? [];
	const before = cues[cue - 1]?.lines.at(-1);
	const after = cues[cue + 1]?.lines[0];
	const translated = translation && current.map((line) => translation[line]).filter((line) => line !== undefined && line !== '');
	if (current.length === 0) {
		return { cue, previous: before ? wrapContext(before) : [], current: [], translation: null, next: after ? wrapContext(after) : [] };
	}
	return {
		cue,
		previous: wrapContext(before),
		current: wrapLyrics(current, LYRIC_WIDTH.large),
		translation: translated && wrapLyrics(translated, LYRIC_WIDTH.small),
		next: translated?.length === 0 && after === undefined ? [] : wrapContext(after)
	};
}
