import { readdirSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

const { readFileMock } = vi.hoisted(() => ({ readFileMock: vi.fn() }));
vi.mock('node:fs/promises', () => ({ readFile: readFileMock }));

async function flushMicrotasks(): Promise<void> {
	for (let i = 0; i < 50; i++) await Promise.resolve();
}

describe('app emoji id map', () => {
	it.each(['repeat_off', 'autoplay_off'] as const)('uses a standard emoji sequence for %s fallback buttons', async (key) => {
		vi.resetModules();
		const { emoji } = await import('./appEmoji.ts');
		expect(emoji(key)).toMatch(new RegExp('^\\p{RGI_Emoji}$', 'v'));
	});

	it('keeps cached ids when a later sync returns a partial map and prefers refreshed ids', async () => {
		vi.resetModules();
		const { emoji, setAppEmojiIdMap } = await import('./appEmoji.ts');

		setAppEmojiIdMap({ pause: 'old-pause', play: 'cached-play' });
		setAppEmojiIdMap({ pause: 'new-pause' });

		expect(emoji('pause')).toBe('<:pause:new-pause>');
		expect(emoji('play')).toBe('<:play:cached-play>');
	});

	it('움직이는 이모지는 테마가 바뀌어도 움직이는 문법으로 적어요', async () => {
		vi.resetModules();
		const { emoji, setAppEmojiIdMap } = await import('./appEmoji.ts');
		const { setContextThemeResolver } = await import('./themeContext.ts');
		setAppEmojiIdMap({ loading: '1', loading_blue: '2' });
		expect(emoji('loading')).toBe('<a:loading:1>');
		try {
			setContextThemeResolver(() => 'blue');
			expect(emoji('loading')).toBe('<a:loading_blue:2>');
		} finally {
			setContextThemeResolver(null);
		}
	});

	it('이모지 이름 규칙에 안 맞는 매핑은 폴백으로 방어해요', async () => {
		vi.resetModules();
		const { emoji, setAppEmojiIdMap } = await import('./appEmoji.ts');

		setAppEmojiIdMap({ 'bad name': '999', a: '1' });

		expect(emoji('bad name', '(폴백)')).toBe('(폴백)');
		expect(emoji('a', '(폴백)')).toBe('(폴백)');
	});
});

describe('서버 테마 이모지', () => {
	it('테마 세트가 있으면 접미사 이모지를, 없으면 기본(분홍) 이모지로 폴백해요', async () => {
		vi.resetModules();
		const { emoji, setAppEmojiIdMap } = await import('./appEmoji.ts');
		const { setContextThemeResolver } = await import('./themeContext.ts');

		setAppEmojiIdMap({ star: '1', star_blue: '2' });
		try {
			setContextThemeResolver(() => 'blue');
			expect(emoji('star')).toBe('<:star_blue:2>');
			setAppEmojiIdMap({ heart: '3' });
			expect(emoji('heart')).toBe('<:heart:3>');
			setContextThemeResolver(() => 'pink');
			expect(emoji('star')).toBe('<:star:1>');
			setContextThemeResolver(null);
			expect(emoji('star')).toBe('<:star:1>');
		} finally {
			setContextThemeResolver(null);
		}
	});
});

describe('app emoji load contract', () => {
	it('빈 매핑은 캐시하지 않고 loadPromise를 리셋한 뒤 30초 재시도를 상한까지 예약해요', async () => {
		vi.useFakeTimers();
		vi.resetModules();
		readFileMock.mockReset();
		readFileMock.mockRejectedValue(new Error('ENOENT'));
		try {
			const { emoji, ensureAppEmojisLoaded } = await import('./appEmoji.ts');

			await ensureAppEmojisLoaded();
			expect(emoji('pause')).toBe('⏸️');
			expect(vi.getTimerCount()).toBe(1);

			const callsAfterFirstLoad = readFileMock.mock.calls.length;
			await ensureAppEmojisLoaded();
			expect(readFileMock.mock.calls.length).toBeGreaterThan(callsAfterFirstLoad);
			expect(vi.getTimerCount()).toBe(1);

			const callsBeforeTimer = readFileMock.mock.calls.length;
			await vi.advanceTimersByTimeAsync(30_000);
			await flushMicrotasks();
			expect(readFileMock.mock.calls.length).toBeGreaterThan(callsBeforeTimer);

			// Retries are capped, so the chain stops on its own instead of looping forever.
			for (let i = 0; i < 6; i++) {
				await vi.advanceTimersByTimeAsync(30_000);
				await flushMicrotasks();
			}
			const callsAfterRetries = readFileMock.mock.calls.length;
			await vi.advanceTimersByTimeAsync(60_000);
			await flushMicrotasks();
			expect(readFileMock.mock.calls.length).toBe(callsAfterRetries);
			expect(vi.getTimerCount()).toBe(0);
		} finally {
			vi.useRealTimers();
		}
	});
});

describe('앱 이모지 그림', () => {
	it('이름마다 그림이 있어서 기본 이모지로 나오지 않아요', async () => {
		const { APP_EMOJI_NAMES } = await import('./appEmoji.ts');
		const files = new Set(readdirSync(new URL('../../../resources/emoji_replacement/', import.meta.url)));
		expect(APP_EMOJI_NAMES.filter((name) => !files.has(`${name}.png`) && !files.has(`${name}.gif`))).toEqual([]);
	});
});
