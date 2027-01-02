import type { AppEmojiFallbackKey } from '@sirubot/utils';
import type { GuildMember } from 'discord.js';

export interface AiToolContext {
	guildId: string | null;
	channelId: string;
	voiceChannelId: string | null;
	member: GuildMember | null;
	userId: string;
	username: string;
}

export type AiToolEffect = 'read' | 'music' | 'settings' | 'memory';

export interface ToolTurnState {
	/** URLs the user typed or web_search returned in this turn. */
	knownUrls: ReadonlySet<string>;
	/** Text the requester did not write is in the conversation. */
	tainted: boolean;
}

/** A music tool must say whether it needs confirmation once text the requester did not write is in the turn. */
export type AiToolImpact =
	| { effect: 'music'; highImpact: boolean | ((args: Record<string, unknown>) => boolean) }
	| { effect: Exclude<AiToolEffect, 'music'>; highImpact?: never };

export type AiTool = AiToolImpact & AiToolBase;

interface AiToolBase {
	name: string;
	returnsExternalContent?: true;
	/** Asks the user even when the effect alone would not need it. */
	needsConfirm?: (args: Record<string, unknown>, turn: ToolTurnState) => boolean;
	summarize?: (args: Record<string, unknown>) => string;
	description: string;
	properties: Record<string, unknown>;
	required: string[];
	/** 답을 기다리는 동안 보여줄 한 줄과 그 앞의 이모지예요. */
	statusIcon: AppEmojiFallbackKey;
	status: string | ((args: Record<string, unknown>) => string);
	execute: (args: Record<string, unknown>, ctx: AiToolContext) => Promise<string>;
}

export interface AiToolDefinition {
	type: 'function';
	function: {
		name: string;
		description: string;
		parameters: {
			type: 'object';
			properties: Record<string, unknown>;
			required: string[];
		};
	};
}
