import { beforeEach, describe, expect, it, vi } from 'vitest';
import { container, UserError } from '@sapphire/framework';
import { AppError } from '../../../../lib/appError.ts';

const { reportError } = vi.hoisted(() => ({ reportError: vi.fn() }));
vi.mock('../../../../lib/errorReport.ts', () => ({ reportError }));
type OnCollect = (component: unknown, session: { settled: boolean }) => Promise<void>;
const { session } = vi.hoisted(() => ({ session: { onCollect: null as unknown } }));
vi.mock('../../../../lib/componentSession.ts', () => ({
	createComponentSession: (_message: unknown, options: { onCollect: unknown }) => (session.onCollect = options.onCollect)
}));

import { libraryId } from '../customIds.ts';
import { playlistErrorMessage } from '../utils/playlistError.ts';
import { openPlaylistPanel } from './playlistSession.ts';

const GENERIC = '처리하지 못했어요.';
const logError = vi.fn();

beforeEach(() => {
	vi.clearAllMocks();
	(container as { logger: unknown }).logger = { error: logError };
});

describe('playlistErrorMessage', () => {
	it('사용자에게 보여 주려고 던진 오류는 그 문구를 써요', () => {
		expect(playlistErrorMessage(new AppError('conflict', '이미 같은 이름이 있어요.'), GENERIC)).toBe('이미 같은 이름이 있어요.');
		expect(playlistErrorMessage(new UserError({ identifier: 'x', message: '곡을 찾지 못했어요.' }), GENERIC)).toBe('곡을 찾지 못했어요.');
		expect(reportError).not.toHaveBeenCalled();
	});

	it('내부 오류는 원문을 숨기고 로그와 Sentry에 남겨요', () => {
		const error = new Error('Invalid `prisma.playlist.findFirst()` invocation: connect ECONNREFUSED 10.0.0.5:5432');
		expect(playlistErrorMessage(error, GENERIC)).toBe(GENERIC);
		expect(logError).toHaveBeenCalledWith('[playlistError]', error);
		expect(reportError).toHaveBeenCalledWith(error);
	});
});

describe('링크로 가져오기', () => {
	const LINK = 'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M';
	const RESULT = { playlistId: 'p1', playlistName: '출근길', created: true, added: 3, duplicates: 0, missing: 0, overLimit: 0 };
	const importLink = vi.fn();
	const editReply = vi.fn(async (_payload: unknown) => ({}));
	const followUp = vi.fn(async (_payload: unknown) => ({}));
	const deferUpdate = vi.fn(async () => undefined);
	const shown = (mock: typeof editReply, index = -1) => JSON.stringify(mock.mock.calls.at(index)![0]);

	async function open() {
		const playlists = [{ id: 'p1', name: '출근길', description: null, _count: { tracks: 3 } }];
		Object.assign(container, {
			playlistImport: { importLink },
			playlistService: {
				getOrCreateFavoritesPlaylist: vi.fn(),
				getUserPlaylists: vi.fn(async () => playlists),
				getPlaylistTracks: vi.fn(async () => ({ playlist: playlists[0], tracks: [] }))
			}
		});
		await openPlaylistPanel({ user: { id: 'u1' }, guildId: 'g1', editReply } as never);
		const ids = [...shown(editReply).matchAll(/"custom_id":"([^"]+)"/g)].map((match) => match[1]!);
		return ids.find((id) => libraryId.decode(id)?.action === 'import')!;
	}
	const press = (customId: string) => ({
		customId,
		inCachedGuild: () => true,
		isButton: () => true,
		isStringSelectMenu: () => false,
		reply: vi.fn(),
		showModal: vi.fn(),
		awaitModalSubmit: vi.fn(async () => ({ deferUpdate, followUp, fields: { getTextInputValue: () => LINK } }))
	});
	const collect = (component: unknown, state = { settled: false }) => (session.onCollect as OnCollect)(component, state);

	it('입력을 받으면 먼저 응답하고, 진행 상황을 보인 뒤 담은 목록을 열어요', async () => {
		importLink.mockImplementation(async () => {
			expect(deferUpdate).toHaveBeenCalled();
			expect(shown(editReply)).toContain('가져오고 있어요');
			return RESULT;
		});
		await collect(press(await open()));
		expect(importLink).toHaveBeenCalledWith({ userId: 'u1', link: LINK });
		expect(shown(editReply)).toContain('플레이리스트를 만들고 3곡을 담았어요');

		const again = [...shown(editReply).matchAll(/"custom_id":"([^"]+)"/g)].map((match) => match[1]!);
		importLink.mockResolvedValue({ ...RESULT, created: false });
		await collect(press(again.find((id) => libraryId.decode(id)?.action === 'import')!));
		expect(importLink).toHaveBeenLastCalledWith({ userId: 'u1', link: LINK, playlistId: 'p1' });
	});

	it('실패하면 이유를 화면에 보여줘요', async () => {
		importLink.mockRejectedValue(new AppError('not_found', '가져올 곡을 찾지 못했어요.'));
		await collect(press(await open()));
		expect(shown(editReply)).toContain('가져올 곡을 찾지 못했어요.');
	});

	it('가져오는 중에 또 누르면 하나만 실행해요', async () => {
		let finish!: (result: typeof RESULT) => void;
		importLink.mockImplementation(() => new Promise((resolve) => (finish = resolve)));
		const customId = await open();
		const first = collect(press(customId));
		await vi.waitFor(() => expect(importLink).toHaveBeenCalledOnce());
		const second = press(customId);
		await collect(second);
		expect(second.reply).toHaveBeenCalledOnce();
		finish(RESULT);
		await first;
		expect(importLink).toHaveBeenCalledOnce();
	});

	it('가져오는 동안 화면이 닫히면 결과를 따로 보내요', async () => {
		const state = { settled: false };
		importLink.mockImplementation(async () => {
			state.settled = true;
			return RESULT;
		});
		const customId = await open();
		await collect(press(customId), state);
		expect(shown(followUp)).toContain('3곡을 담았어요');
		expect(shown(editReply)).toContain('가져오고 있어요');
	});

	it('가져온 뒤 화면을 못 고치면 실패라고 하지 않고 결과를 따로 보내요', async () => {
		followUp.mockClear();
		importLink.mockImplementation(async () => {
			editReply.mockRejectedValueOnce(new Error('Unknown Message'));
			return RESULT;
		});
		await collect(press(await open()));
		expect(followUp).toHaveBeenCalledOnce();
		expect(shown(followUp)).toContain('3곡을 담았어요');
		expect(shown(editReply)).not.toContain('가져오지 못했어요');
	});
});
