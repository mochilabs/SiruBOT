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

const { requestPlay } = vi.hoisted(() => ({ requestPlay: vi.fn() }));
vi.mock('../utils/playRequest.ts', () => ({ requestPlay }));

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
				getPlaylistPreviews: vi.fn(async () => []),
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

	it('쪽 번호를 잘못 쓰면 쓸 수 있는 번호를 알려요', async () => {
		const { sessionId } = libraryId.decode(await open()) as { sessionId: string };
		await collect(press(libraryId.encode('page', { sessionId })));
		expect(shown(editReply)).toContain('쪽 번호는 **1**부터');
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

describe('목록에서 곡 고르기', () => {
	const editReply = vi.fn(async (_payload: unknown) => ({}));
	const removeEntryById = vi.fn(async () => true);
	const last = () => JSON.stringify(editReply.mock.calls.at(-1)![0]);
	const idOf = (action: string) =>
		[...last().matchAll(/"custom_id":"([^"]+)"/g)].map((m) => m[1]!).find((id) => libraryId.decode(id)?.action === action)!;
	const collect = async (action: string, values?: string[]) => {
		const component = {
			customId: idOf(action),
			values,
			deferred: true,
			inCachedGuild: () => true,
			isButton: () => !values,
			isStringSelectMenu: () => Boolean(values),
			deferUpdate: vi.fn(),
			deleteReply: vi.fn(async () => undefined)
		};
		await (session.onCollect as OnCollect)(component, { settled: false });
		return component;
	};

	beforeEach(async () => {
		const playlist = { id: 'p1', name: '출근길', description: null, _count: { tracks: 1 } };
		const tracks = [{ id: 'e1', track: { title: '곡', artist: '가수', url: 'https://youtu.be/a' } }];
		Object.assign(container, {
			playlistService: {
				getOrCreateFavoritesPlaylist: vi.fn(),
				getPlaylistPreviews: vi.fn(async () => []),
				getUserPlaylists: vi.fn(async () => [playlist]),
				getPlaylistById: vi.fn(async () => playlist),
				getPlaylistTracks: vi.fn(async () => ({ playlist, tracks })),
				removeEntryById
			}
		});
		await openPlaylistPanel({ user: { id: 'u1' }, guildId: 'g1', editReply } as never);
		await collect('open', ['p1']);
	});

	it('고른 곡을 재생하고 목록에서 빼지 않아요', async () => {
		const component = await collect('playTrack', ['e1']);
		expect(requestPlay).toHaveBeenCalledExactlyOnceWith(component, { query: 'https://youtu.be/a' });
		expect(removeEntryById).not.toHaveBeenCalled();
		expect(idOf('playTrack')).toBeDefined();
	});

	it('재생하지 못하면 기다리는 답장을 지우고 이유를 보여줘요', async () => {
		requestPlay.mockRejectedValueOnce(new AppError('forbidden', '음성 채널에 먼저 들어가 주세요.'));
		const component = await collect('playTrack', ['e1']);
		expect(component.deleteReply).toHaveBeenCalledOnce();
		expect(last()).toContain('음성 채널에 먼저 들어가 주세요.');
	});

	it('곡 빼기를 누르고 고르면 확인한 뒤에 빼요', async () => {
		await collect('removePick');
		await collect('remove', ['e1']);
		expect(removeEntryById).not.toHaveBeenCalled();
		await collect('confirm');
		expect(removeEntryById).toHaveBeenCalledExactlyOnceWith('u1', 'p1', 'e1');
		expect(requestPlay).not.toHaveBeenCalled();
	});
});

describe('대표 그림', () => {
	const renderPlaylistCover = vi.fn();
	const editReply = vi.fn(async (_payload: unknown) => ({}));
	const last = () => editReply.mock.calls.at(-1)![0] as { files: unknown[]; attachments: unknown[] };

	async function openTracks() {
		const playlist = { id: 'p1', name: '출근길', description: null, _count: { tracks: 7 } };
		const tracks = Array.from({ length: 7 }, (_, index) => ({
			id: `e${index}`,
			track: {
				title: `곡${index}`,
				artist: '가수',
				source: 'youtube',
				duration: 60_000,
				thumbnail: `https://i.ytimg.com/vi/${index}/hqdefault.jpg`,
				url: ''
			}
		}));
		Object.assign(container, {
			dataApi: { renderPlaylistCover },
			playlistService: {
				getOrCreateFavoritesPlaylist: vi.fn(),
				getPlaylistPreviews: vi.fn(async () => tracks.map(({ track }) => ({ playlistId: 'p1', track }))),
				getUserPlaylists: vi.fn(async () => [playlist]),
				getPlaylistTracks: vi.fn(async () => ({ playlist, tracks }))
			}
		});
		await openPlaylistPanel({ user: { id: 'u1' }, guildId: 'g1', editReply } as never);
		const press = async (action: string, values: string[] = []) => {
			const ids = [...JSON.stringify(last()).matchAll(/"custom_id":"([^"]+)"/g)].map((match) => match[1]!);
			await (session.onCollect as OnCollect)(
				{
					customId: ids.find((id) => libraryId.decode(id)?.action === action),
					values,
					inCachedGuild: () => true,
					isButton: () => values.length === 0,
					isStringSelectMenu: () => values.length > 0,
					deferUpdate: vi.fn()
				},
				{ settled: false }
			);
		};
		await press('open', ['p1']);
		return press;
	}

	it('목록을 열면 앞의 네 곡으로 그리고, 쪽을 넘겨도 다시 그리지 않아요', async () => {
		renderPlaylistCover.mockResolvedValue(Buffer.from('png'));
		const press = await openTracks();
		expect(JSON.stringify(last())).toContain('attachment://playlist-cover-0.png');
		await press('next');
		expect(last().files).toHaveLength(1);
		expect(renderPlaylistCover).toHaveBeenCalledOnce();
		expect(renderPlaylistCover.mock.calls[0]![0]).toHaveLength(4);
		await press('home');
		expect(JSON.stringify(last())).toContain('7곡, 7분');
		expect(last()).toMatchObject({ attachments: [] });
		expect(last().files).toHaveLength(1);
		expect(renderPlaylistCover).toHaveBeenCalledOnce();
	});

	it('그림을 못 그리면 첫 곡의 그림을 그대로 써요', async () => {
		renderPlaylistCover.mockResolvedValue(null);
		await openTracks();
		expect(last().files).toEqual([]);
		expect(JSON.stringify(last())).not.toContain('attachment://');
		expect(JSON.stringify(last())).toContain('https://i.ytimg.com/vi/0/hqdefault.jpg');
		expect(JSON.stringify(last())).toContain('출근길');
	});
});
