import { container } from '@sapphire/framework';
import type { AutocompleteInteraction } from 'discord.js';
import { CHOICE_LIMIT } from '../../../../lib/autocomplete.ts';
import { truncateText } from '../../../../lib/text.ts';
import { getSimpleYouTubeSuggestions } from '../../../../services/dataApiClient.ts';
import type { TrackSuggestion } from '../../application/trackSuggestions.ts';

const CHOICE_NAME_MAX = 100;
const CHOICE_VALUE_MAX = 100;
const HISTORY_MATCH_LIMIT = 5;
const UNKNOWN_ARTIST = '(아티스트 정보 없음)';
const DEFAULT_QUERIES = ['인기 음악', '최신 K-POP', '팝송 모음', '힙합 음악', '발라드 명곡', '일본 음악', '클래식 음악', '재즈 음악'];

export type PlayQueryMode = 'play' | 'search';
interface Choice {
	name: string;
	value: string;
}

function clipValue(text: string): string {
	let clipped = '';
	for (const char of text) {
		if (clipped.length + char.length > CHOICE_VALUE_MAX) break;
		clipped += char;
	}
	return clipped;
}

const SAVED_PLAYLIST_PREFIX = 'playlist:';
const PLAYLIST_CHOICE_LIMIT = 5;

export const savedPlaylistQuery = (playlistId: string): string => `${SAVED_PLAYLIST_PREFIX}${playlistId}`;

export function savedPlaylistIdOf(query: string): string | null {
	return query.startsWith(SAVED_PLAYLIST_PREFIX) ? query.slice(SAVED_PLAYLIST_PREFIX.length) : null;
}

export interface PlaylistChoiceSource {
	id: string;
	name: string;
	trackCount: number;
}

function historyChoice(track: TrackSuggestion, mode: PlayQueryMode): Choice {
	const hasArtist = track.artist.length > 0 && track.artist !== UNKNOWN_ARTIST;
	const useUrl = mode === 'play' && /^https?:\/\//.test(track.url) && track.url.length <= CHOICE_VALUE_MAX;
	return {
		name: labelled('🕘', hasArtist ? `${track.title} - ${track.artist}` : track.title, ' · 최근 들은 곡'),
		value: useUrl ? track.url : clipValue(hasArtist ? `${track.title} ${track.artist}` : track.title)
	};
}

/** 이름이 길어도 뒤에 붙는 설명이 잘리지 않게 이름만 줄여요. */
function labelled(icon: string, text: string, suffix = ''): string {
	return `${icon} ${truncateText(text, CHOICE_NAME_MAX - icon.length - 1 - suffix.length)}${suffix}`;
}

function playlistChoice({ id, name, trackCount }: PlaylistChoiceSource): Choice {
	return { name: labelled('📁', name, ` (${trackCount}곡)`), value: savedPlaylistQuery(id) };
}

function textChoice(text: string): Choice {
	return { name: labelled('🔎', text), value: clipValue(text) };
}

function uniqueChoices(choices: Choice[]): Choice[] {
	const seen = new Set<string>();
	const unique: Choice[] = [];
	for (const choice of choices) {
		if (seen.has(choice.value)) continue;
		seen.add(choice.value);
		unique.push(choice);
	}
	return unique.slice(0, CHOICE_LIMIT);
}

export async function buildPlayQueryChoices(input: {
	query: string;
	mode: PlayQueryMode;
	loadHistory: () => Promise<readonly TrackSuggestion[]>;
	loadPlaylists: () => Promise<readonly PlaylistChoiceSource[]>;
	fetchSuggestions: (query: string) => Promise<string[]>;
}): Promise<Choice[]> {
	const query = input.query.trim();
	const needle = query.toLocaleLowerCase();
	const [playlists, history, suggestions] = await Promise.all([
		input.loadPlaylists(),
		input.loadHistory(),
		query.length < 2 ? Promise.resolve([]) : input.fetchSuggestions(query)
	]);
	const owned = playlists
		.filter((playlist) => playlist.trackCount > 0 && playlist.name.toLocaleLowerCase().includes(needle))
		.slice(0, PLAYLIST_CHOICE_LIMIT)
		.map(playlistChoice);
	const matches = history
		.filter((track) => track.title.toLocaleLowerCase().includes(needle) || track.artist.toLocaleLowerCase().includes(needle))
		.map((track) => historyChoice(track, input.mode));

	if (query.length < 2) return uniqueChoices([...owned, ...(matches.length > 0 ? matches : DEFAULT_QUERIES.map(textChoice))]);

	const fallback = suggestions.length > 0 ? suggestions : [query];
	return uniqueChoices([...owned, ...matches.slice(0, HISTORY_MATCH_LIMIT), ...fallback.map(textChoice)]);
}

export async function respondPlayQuery(interaction: AutocompleteInteraction, mode: PlayQueryMode): Promise<void> {
	const focused = interaction.options.getFocused(true);
	if (focused.name !== 'query') return interaction.respond([]);

	const warn = (what: string) => (error: unknown) => {
		container.logger.warn(`[autocomplete] ${what} lookup failed: ${error instanceof Error ? error.message : String(error)}`);
		return [];
	};
	const choices = await buildPlayQueryChoices({
		query: String(focused.value),
		mode,
		loadPlaylists: async () => {
			if (mode === 'search') return [];
			const playlists = await container.playlistService.getUserPlaylists(interaction.user.id).catch(warn('playlist'));
			return playlists.map(({ id, name, _count }) => ({ id, name, trackCount: _count.tracks }));
		},
		loadHistory: () => container.trackSuggestions.getForUser(interaction.user.id).catch(warn('play history')),
		fetchSuggestions: (query) => getSimpleYouTubeSuggestions(query, CHOICE_LIMIT).catch(() => [])
	});
	await interaction.respond(choices);
}
