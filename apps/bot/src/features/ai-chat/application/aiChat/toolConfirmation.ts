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

export interface ToolCallInfo {
	toolName: string;
	rawArguments?: string;
}

const HIGH_IMPACT_MUSIC_TOOLS = new Set(['music_playlist', 'music_shuffle', 'music_remove', 'music_stop']);

export const TOOL_DENIED_OUTPUT = JSON.stringify({ status: 'denied', error: '사용자가 거절했어요. 이 작업은 실행하지 않았어요.' });

function hasUrlInQuery(rawArguments?: string): boolean {
	if (!rawArguments) return false;
	try {
		const parsed: unknown = JSON.parse(rawArguments);
		const query = parsed && typeof parsed === 'object' && 'query' in parsed ? (parsed as { query?: unknown }).query : undefined;
		return typeof query === 'string' && /\bhttps?:\/\//i.test(query);
	} catch {
		return /\bhttps?:\/\//i.test(rawArguments);
	}
}

function volumeWriteRequested(rawArguments?: string): boolean {
	if (!rawArguments) return false;
	try {
		const parsed: unknown = JSON.parse(rawArguments);
		if (parsed === null || typeof parsed !== 'object') return false;
		const volume = (parsed as { volume?: unknown }).volume;
		return volume !== undefined && volume !== null;
	} catch {
		return false;
	}
}

export function isHighImpactMusicTool(toolName: string, rawArguments?: string): boolean {
	if (HIGH_IMPACT_MUSIC_TOOLS.has(toolName)) return true;
	if (toolName === 'music_volume') return volumeWriteRequested(rawArguments);
	return toolName === 'music_play' && hasUrlInQuery(rawArguments);
}

export function requiresConfirmation(effect: AiToolEffect | undefined, taint: ToolTaintState, call?: ToolCallInfo): boolean {
	if (effect === 'settings') return true;
	const anyTaint = taint.externalContent || taint.historyHasOthers;
	if (effect === 'memory') return anyTaint;
	if (effect === 'music') {
		if (taint.externalContent) return true;
		if (taint.historyHasOthers && call) return isHighImpactMusicTool(call.toolName, call.rawArguments);
		return false;
	}
	return false;
}
