export const TRANSITION_MODES = ['off', 'crossfade', 'automix'] as const;
export type TransitionMode = (typeof TRANSITION_MODES)[number];
export type TransitionFlags = { crossfadeEnabled: boolean; automixEnabled: boolean };
export function transitionMode(settings: TransitionFlags): TransitionMode {
	return settings.automixEnabled ? 'automix' : settings.crossfadeEnabled ? 'crossfade' : 'off';
}

export function transitionFlags(mode: TransitionMode): TransitionFlags {
	return { crossfadeEnabled: mode !== 'off', automixEnabled: mode === 'automix' };
}

export function isTransitionMode(value: unknown): value is TransitionMode {
	return value === 'off' || value === 'crossfade' || value === 'automix';
}

export const TRANSITION_LABELS: Record<TransitionMode, string> = {
	off: '끄기',
	crossfade: '크로스페이드',
	automix: '자동 믹스'
};

/** 고르는 메뉴가 아니라 지금 상태를 보여줄 때 써요. */
export const TRANSITION_STATUS_LABELS: Record<TransitionMode, string> = { ...TRANSITION_LABELS, off: '꺼짐' };
