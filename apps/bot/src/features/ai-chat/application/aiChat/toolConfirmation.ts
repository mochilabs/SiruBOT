import type { AiToolEffect } from '../aiTools/types.ts';

export interface ToolConfirmRequest {
	toolName: string;
	effect: AiToolEffect;
	summary: string;
	tainted: boolean;
}

export interface ToolTaintState {
	/** Output from an external-content tool (web_fetch, web_search, music_lyrics) entered this turn. */
	externalContent: boolean;
	/** Other members' messages or shared channel history are visible in this turn. */
	historyHasOthers: boolean;
}

export const TOOL_DENIED_OUTPUT = JSON.stringify({ status: 'denied', error: '사용자가 거절했어요. 이 작업은 실행하지 않았어요.' });

export function requiresConfirmation(effect: AiToolEffect | undefined, taint: ToolTaintState, highImpact: boolean): boolean {
	if (effect === 'settings') return true;
	const tainted = taint.externalContent || taint.historyHasOthers;
	if (effect === 'memory') return tainted;
	return effect === 'music' && highImpact && tainted;
}
