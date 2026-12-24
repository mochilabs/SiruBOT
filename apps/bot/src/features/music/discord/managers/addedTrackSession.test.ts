import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RepliableInteraction } from 'discord.js';
import { showAddedTrack } from './addedTrackSession.ts';

const mocks = vi.hoisted(() => ({
	session: vi.fn(),
	withdrawOwn: vi.fn(),
	replaceOwn: vi.fn(),
	preview: vi.fn(),
	skip: vi.fn(),
	updateController: vi.fn(),
	error: vi.fn(),
	favorite: vi.fn()
}));

vi.mock('@sapphire/framework', () => ({
	UserError: class extends Error {},
	container: {
		queueControl: { withdrawOwn: mocks.withdrawOwn, replaceOwn: mocks.replaceOwn },
		musicPlay: { preview: mocks.preview },
		voteSkip: { request: mocks.skip },
		playerNotifier: { updateController: mocks.updateController }
	}
}));
vi.mock('../../../../lib/componentSession.ts', () => ({ createComponentSession: mocks.session }));
vi.mock('../../application/actor.ts', () => ({ actorFromMember: () => 'actor' }));
vi.mock('../../lavalink/queue/queueWrapper.ts', () => ({ ensureTrackUid: (track: { uid: string }) => track.uid }));
vi.mock('../../../../lib/componentErrors.ts', () => ({ replyComponentError: mocks.error }));
vi.mock('../utils/favorites.ts', () => ({ saveToFavorites: mocks.favorite }));
vi.mock('./voteSkip.ts', () => ({ listenerIdsOf: () => new Set() }));

const track = (id: string) => ({
	uid: `uid-${id}`,
	requester: { id: 'u' },
	info: { identifier: id, title: `곡 ${id}`, author: '가수', duration: 1000 }
});
const added = track('A');
const player = { position: 0, queue: { current: track('now'), tracks: [added] } };

async function open(search: { query: string; platform: 'ytsearch' } | null = { query: '곡', platform: 'ytsearch' }) {
	const interaction = { user: { id: 'owner' }, editReply: vi.fn(), deferReply: vi.fn(), deleteReply: vi.fn().mockResolvedValue(null) };
	await showAddedTrack(interaction as unknown as RepliableInteraction<'cached'>, { player: player as never, track: added as never, search });
	const { onCollect } = mocks.session.mock.calls.at(-1)![1];
	const press = (action: string, userId = 'owner') => {
		const button = {
			customId: `added-track:v1:${action}`,
			user: { id: userId },
			member: {},
			deferUpdate: vi.fn(),
			deferReply: vi.fn(),
			editReply: vi.fn(),
			deleteReply: vi.fn().mockResolvedValue(null)
		};
		return Promise.resolve(onCollect(button, { settle: () => true })).then(() => button);
	};
	const shown = () => JSON.stringify(interaction.editReply.mock.calls.at(-1)![0].components[0].toJSON());
	return { press, shown };
}

beforeEach(() => vi.clearAllMocks());

describe('추가한 곡 카드', () => {
	it('추가를 취소하면 그 곡만 빼고 카드를 결과로 바꿔요', async () => {
		mocks.withdrawOwn.mockResolvedValue('changed');
		const { press, shown } = await open();
		await press('cancel');
		expect(mocks.withdrawOwn).toHaveBeenCalledWith('actor', 'uid-A');
		expect(shown()).toContain('대기열에서 뺐어요');
	});

	it('이미 재생 중이면 취소하지 않고 이유를 알려요', async () => {
		mocks.withdrawOwn.mockResolvedValue('playing');
		const { press } = await open();
		await press('cancel');
		expect(mocks.error.mock.calls[0]![1].message).toContain('이미 재생 중');
	});

	it('다른 사람은 취소하지 못하지만 즐겨찾기에는 담을 수 있어요', async () => {
		const { press } = await open();
		await press('cancel', 'other');
		expect(mocks.withdrawOwn).not.toHaveBeenCalled();
		expect(mocks.error.mock.calls[0]![1].kind).toBe('forbidden');
		await press('favorite', 'other');
		expect(mocks.favorite).toHaveBeenCalledOnce();
	});

	it('링크로 넣은 곡에는 다른 곡 고르기가 없어요', async () => {
		expect((await open(null)).shown()).not.toContain('다른 곡 고르기');
		expect((await open()).shown()).toContain('다른 곡 고르기');
	});

	it.each([
		['changed', 0],
		['playing', 1]
	] as const)('다른 곡을 고르면 바꾸고, %s이면 건너뛰기를 %d번 요청해요', async (outcome, skips) => {
		mocks.preview.mockResolvedValue({ tracks: [track('A'), track('B')] });
		mocks.replaceOwn.mockResolvedValue(outcome);
		const { press, shown } = await open();
		const button = await press('change');
		expect(JSON.stringify(button.editReply.mock.calls[0]![0].components[0].toJSON())).not.toContain('곡 A');

		const { onCollect } = mocks.session.mock.calls.at(-1)![1];
		await onCollect({ id: 's', customId: 'added-track:v1:pick', values: ['0'], member: {}, deferUpdate: vi.fn() }, { settle: () => true });
		expect(mocks.replaceOwn).toHaveBeenCalledWith('actor', 'uid-A', expect.objectContaining({ uid: 'uid-B' }));
		expect(mocks.skip).toHaveBeenCalledTimes(skips);
		expect(shown()).toContain('곡 B');
	});
});
