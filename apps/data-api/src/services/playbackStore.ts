import type { PlaybackEvent, PlaybackEventType } from '@sirubot/utils/dataApiContract';
import { BoundedMap } from '@sirubot/utils/boundedMap';

export type { PlaybackEvent, PlaybackEventType };

const MAX_EVENTS = 500;
const NODE_MERGE_WINDOW_MS = 60_000;
const NODE_MERGE_SCAN = 25;
const events: PlaybackEvent[] = [];
const counts: Record<PlaybackEventType, number> = {
	track_start: 0,
	track_end: 0,
	track_stuck: 0,
	track_error: 0,
	queue_end: 0,
	playback_abort: 0,
	node_disconnect: 0,
	node_error: 0
};
const lastByGuild = new BoundedMap<string, PlaybackEvent>(5_000);
const ERRORS_KEPT = 10;
const errorsByGuild = new BoundedMap<string, PlaybackEvent[]>(1_000);
const nodeErrors: PlaybackEvent[] = [];

const isGuildError = ({ type }: PlaybackEvent) => type === 'track_stuck' || type === 'track_error' || type === 'playback_abort';

function isNodeEvent(event: PlaybackEvent): boolean {
	return event.type === 'node_disconnect' || event.type === 'node_error';
}

export function recordPlaybackEvent(input: Omit<PlaybackEvent, 'count'> & { count?: number }): void {
	const event: PlaybackEvent = { ...input, count: input.count ?? 1 };
	counts[event.type]++;
	if (isNodeEvent(event)) {
		for (let i = events.length - 1; i >= 0 && i > events.length - 1 - NODE_MERGE_SCAN; i--) {
			const prev = events[i];
			if (!isNodeEvent(prev) || prev.type !== event.type || prev.nodeId !== event.nodeId) continue;
			if (event.at - prev.at > NODE_MERGE_WINDOW_MS) break;
			prev.count += event.count;
			if (event.reason) prev.reason = event.reason;
			return;
		}
	}
	events.push(event);
	if (events.length > MAX_EVENTS) events.splice(0, events.length - MAX_EVENTS);
	if (event.guildId) lastByGuild.set(event.guildId, event);
	if (event.guildId && isGuildError(event)) {
		errorsByGuild.set(event.guildId, [...(errorsByGuild.get(event.guildId) ?? []), event].slice(-ERRORS_KEPT));
	}
	if (isNodeEvent(event)) {
		nodeErrors.push(event);
		if (nodeErrors.length > ERRORS_KEPT) nodeErrors.shift();
	}
}

/** One guild's own errors plus node errors, which carry no guild. Other guilds' errors never push these out. */
export function guildPlaybackErrors(guildId: string): PlaybackEvent[] {
	return [...(errorsByGuild.get(guildId) ?? []), ...nodeErrors].sort((a, b) => a.at - b.at);
}

export function playbackSnapshot(): {
	counts: Record<PlaybackEventType, number>;
	total: number;
	guilds: number;
	recentErrors: PlaybackEvent[];
} {
	return {
		counts: { ...counts },
		total: events.length,
		guilds: lastByGuild.size,
		recentErrors: events.filter((e) => isGuildError(e) || isNodeEvent(e)).slice(-20)
	};
}
