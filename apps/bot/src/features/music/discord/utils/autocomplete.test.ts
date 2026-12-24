import { describe, expect, it, vi } from 'vitest';
import { buildPlayQueryChoices, savedPlaylistIdOf } from './autocomplete.ts';

const history = [
	{ title: '좋은 날', artist: 'IU', url: 'https://www.youtube.com/watch?v=jeqdYqsrsA0' },
	{ title: 'Hype Boy', artist: 'NewJeans', url: 'https://www.youtube.com/watch?v=11cta61wi0g' },
	{ title: 'untitled', artist: '(아티스트 정보 없음)', url: `https://example.com/${'x'.repeat(120)}` }
];

const noSuggestions = vi.fn(async () => []);
const noPlaylists = async () => [];

describe('buildPlayQueryChoices', () => {
	it('shows the history as "title - artist" with the track URL for play when nothing is typed', async () => {
		const choices = await buildPlayQueryChoices({
			query: '',
			mode: 'play',
			loadHistory: async () => history,
			loadPlaylists: noPlaylists,
			fetchSuggestions: noSuggestions
		});
		expect(choices).toEqual([
			{ name: '🕘 좋은 날 - IU · 최근 들은 곡', value: history[0]!.url },
			{ name: '🕘 Hype Boy - NewJeans · 최근 들은 곡', value: history[1]!.url },
			{ name: '🕘 untitled · 최근 들은 곡', value: 'untitled' }
		]);
		expect(noSuggestions).not.toHaveBeenCalled();
	});

	it('sends a search query instead of the URL for search', async () => {
		const choices = await buildPlayQueryChoices({
			query: '',
			mode: 'search',
			loadHistory: async () => history,
			loadPlaylists: noPlaylists,
			fetchSuggestions: noSuggestions
		});
		expect(choices[0]).toEqual({ name: '🕘 좋은 날 - IU · 최근 들은 곡', value: '좋은 날 IU' });
	});

	it('falls back to the default queries when the user has no history', async () => {
		const choices = await buildPlayQueryChoices({
			query: '',
			mode: 'play',
			loadHistory: async () => [],
			loadPlaylists: noPlaylists,
			fetchSuggestions: noSuggestions
		});
		expect(choices[0]).toEqual({ name: '🔎 인기 음악', value: '인기 음악' });
	});

	it('filters the history by one typed character', async () => {
		const choices = await buildPlayQueryChoices({
			query: 'n',
			mode: 'play',
			loadHistory: async () => history,
			loadPlaylists: noPlaylists,
			fetchSuggestions: noSuggestions
		});
		expect(choices.map((choice) => choice.name)).toEqual(['🕘 Hype Boy - NewJeans · 최근 들은 곡', '🕘 untitled · 최근 들은 곡']);
	});

	it('puts matching history above YouTube suggestions and drops duplicates', async () => {
		const fetchSuggestions = vi.fn(async () => ['hype boy', 'hype boy']);
		const choices = await buildPlayQueryChoices({
			query: 'hype',
			mode: 'search',
			loadHistory: async () => history,
			loadPlaylists: noPlaylists,
			fetchSuggestions
		});
		expect(choices).toEqual([
			{ name: '🕘 Hype Boy - NewJeans · 최근 들은 곡', value: 'Hype Boy NewJeans' },
			{ name: '🔎 hype boy', value: 'hype boy' }
		]);
	});

	it('still offers the typed query when there are no suggestions', async () => {
		const fetchSuggestions = vi.fn(async () => []);
		const choices = await buildPlayQueryChoices({
			query: 'zzz',
			mode: 'play',
			loadHistory: async () => history,
			loadPlaylists: noPlaylists,
			fetchSuggestions
		});
		expect(choices).toEqual([{ name: '🔎 zzz', value: 'zzz' }]);
	});

	it('starts the history lookup and the suggestion fetch together', async () => {
		const order: string[] = [];
		await buildPlayQueryChoices({
			query: 'hype',
			mode: 'play',
			loadHistory: async () => {
				order.push('history:start');
				await Promise.resolve();
				order.push('history:end');
				return history;
			},
			loadPlaylists: noPlaylists,
			fetchSuggestions: async () => {
				order.push('suggestions:start');
				return [];
			}
		});
		expect(order.indexOf('suggestions:start')).toBeLessThan(order.indexOf('history:end'));
	});

	it('never splits an emoji when clipping a value to 100 characters', async () => {
		const title = `${'a'.repeat(99)}😀`;
		const choices = await buildPlayQueryChoices({
			query: '',
			mode: 'search',
			loadHistory: async () => [{ title, artist: '', url: '' }],
			loadPlaylists: noPlaylists,
			fetchSuggestions: noSuggestions
		});
		expect(choices[0]!.value).toBe('a'.repeat(99));
	});

	it('곡이 담긴 내 플레이리스트를 맨 위에 두고, 고르면 그 목록을 가리키는 값을 써요', async () => {
		const choices = await buildPlayQueryChoices({
			query: '드라이브',
			mode: 'play',
			loadHistory: async () => [{ title: '드라이브', artist: '', url: '' }],
			loadPlaylists: async () => [
				{ id: 'p1', name: '드라이브', trackCount: 23 },
				{ id: 'p2', name: '드라이브 새 목록', trackCount: 0 }
			],
			fetchSuggestions: async () => ['드라이브 팝송']
		});
		expect(choices.map((choice) => choice.name)).toEqual(['📁 드라이브 (23곡)', '🕘 드라이브 · 최근 들은 곡', '🔎 드라이브 팝송']);
		expect(savedPlaylistIdOf(choices[0]!.value)).toBe('p1');
		expect(savedPlaylistIdOf('드라이브')).toBeNull();
	});

	it('이름이 길어도 곡 수가 잘리지 않아요', async () => {
		const [choice] = await buildPlayQueryChoices({
			query: '',
			mode: 'play',
			loadHistory: async () => [],
			loadPlaylists: async () => [{ id: 'p1', name: '가'.repeat(80) + '나'.repeat(40), trackCount: 7 }],
			fetchSuggestions: noSuggestions
		});
		expect(choice!.name).toHaveLength(100);
		expect(choice!.name.endsWith('(7곡)')).toBe(true);
	});
});
