import { describe, expect, it } from 'vitest';
import { findMessagesToPurge } from './purgeMessages.ts';

type Msg = { id: string; author: { id: string; bot: boolean }; content: string; attachments: { size: number }; createdTimestamp: number };

const DAY = 86400_000;
const plain = (id: string, overrides: Partial<Msg> = {}): Msg => ({
	id,
	author: { id: 'other', bot: false },
	content: '',
	attachments: { size: 0 },
	createdTimestamp: Date.now(),
	...overrides
});

describe('메시지 청소 필터', () => {
	it('대상 사용자의 메시지를 찾을 때 최근 N개에서 멈추지 않고 끝까지 찾아요', async () => {
		const now = Date.now();
		const pages = [
			Array.from({ length: 100 }, (_, i) =>
				plain(String(i), { author: { id: i === 0 ? 'target' : 'other', bot: false }, createdTimestamp: now })
			),
			[plain('next', { author: { id: 'target', bot: false }, createdTimestamp: now })]
		];
		const result = await findMessagesToPurge(async () => pages.shift() ?? [], 2, { userId: 'target' }, now);
		expect(result.messages.map((message) => message.id)).toEqual(['0', 'next']);
	});

	it('14일이 지난 메시지는 포함하지 않아요', async () => {
		const now = Date.now();
		const result = await findMessagesToPurge(
			async () => [plain('old', { author: { id: 'target', bot: false }, createdTimestamp: now - 14 * DAY })],
			1,
			{ userId: 'target' },
			now
		);
		expect(result.messages).toEqual([]);
	});

	it('시루가 보낸 메시지만 골라요. 다른 봇의 메시지는 제외해요', async () => {
		const now = Date.now();
		const page = [
			plain('human'),
			plain('other-bot', { author: { id: 'other-bot', bot: true } }),
			plain('siru', { author: { id: 'siru', bot: true } })
		];
		const result = await findMessagesToPurge(async (_, before) => (before ? [] : page), 5, { botId: 'siru' }, now);
		expect(result.messages.map((message) => message.id)).toEqual(['siru']);
	});

	it('키워드는 대소문자를 구분하지 않고 포함 여부로 골라요', async () => {
		const now = Date.now();
		const page = [plain('a', { content: 'Hello World' }), plain('b', { content: 'bye' })];
		const result = await findMessagesToPurge(async (_, before) => (before ? [] : page), 5, { keyword: 'hello' }, now);
		expect(result.messages.map((message) => message.id)).toEqual(['a']);
	});

	it('첨부파일과 링크 조건을 골라요', async () => {
		const now = Date.now();
		const page = [
			plain('file', { attachments: { size: 1 } }),
			plain('link', { content: 'see https://example.com' }),
			plain('none', { content: 'text only' })
		];
		const attachments = await findMessagesToPurge(async (_, before) => (before ? [] : page), 5, { hasAttachment: true }, now);
		const links = await findMessagesToPurge(async (_, before) => (before ? [] : page), 5, { hasLink: true }, now);
		expect(attachments.messages.map((message) => message.id)).toEqual(['file']);
		expect(links.messages.map((message) => message.id)).toEqual(['link']);
	});

	it('기간을 지정하면 그 이전 메시지에서 멈춰요', async () => {
		const now = Date.now();
		const page = [
			plain('recent', { createdTimestamp: now - DAY }),
			plain('older', { createdTimestamp: now - 3 * DAY }),
			plain('oldest', { createdTimestamp: now - 2 * DAY })
		];
		const result = await findMessagesToPurge(async (_, before) => (before ? [] : page), 5, { sinceMs: 2 * DAY }, now);
		expect(result.messages.map((message) => message.id)).toEqual(['recent']);
	});

	it('여러 조건은 모두 만족해야 골라요', async () => {
		const now = Date.now();
		const page = [
			plain('match', { author: { id: 'u', bot: false }, content: 'deploy done' }),
			plain('wrong-user', { author: { id: 'x', bot: false }, content: 'deploy done' }),
			plain('wrong-word', { author: { id: 'u', bot: false }, content: 'hello' })
		];
		const result = await findMessagesToPurge(async (_, before) => (before ? [] : page), 5, { userId: 'u', keyword: 'deploy' }, now);
		expect(result.messages.map((message) => message.id)).toEqual(['match']);
	});

	it('고정 패널은 빼고도 요청한 개수를 채워요', async () => {
		const now = Date.now();
		const page = [plain('a'), plain('panel'), plain('b'), plain('c')];
		const result = await findMessagesToPurge(async (_, before) => (before ? [] : page), 3, { excludeId: 'panel' }, now);
		expect(result.messages.map((message) => message.id)).toEqual(['a', 'b', 'c']);
	});
});
