import type { LyricLine } from '@sirubot/utils/lrc';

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

/** 줄 수가 바뀌면 아래 버튼이 움직여서, 빈 자리도 늘 글자로 채워요. */
/** 가사 칸에 넣을 것이에요. 아직 찾는 중이거나 보여줄 가사가 없으면 그 상태예요. */
export type LyricSlot = PanelLyricFrame | 'searching' | 'missing';

export interface PanelLyricFrame {
	cue: number;
	previous: string;
	current: string;
	/** 번역이 없는 곡은 null이고, 그 곡에서는 줄을 만들지 않아요. */
	translation: string | null;
	next: string;
}

export function lyricFrame(cues: readonly LyricCue[], cue: number, translation: Record<string, string> | null): PanelLyricFrame {
	const current = cues[cue]?.lines ?? [];
	const translated = translation && current.map((line) => translation[line]).filter(Boolean);
	return {
		cue,
		previous: cues[cue - 1]?.lines.at(-1) ?? REST,
		current: current.join(' / ') || REST,
		translation: translated ? translated.join(' / ') || REST : null,
		next: cues[cue + 1]?.lines[0] ?? REST
	};
}
