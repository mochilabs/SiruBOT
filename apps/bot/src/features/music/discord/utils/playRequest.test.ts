import { container } from '@sapphire/framework';
import { MessageFlags } from 'discord.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./playGate.ts', () => ({ ensurePlayable: vi.fn(async () => true), assertMusicChannel: vi.fn() }));

import { savedPlaylistQuery } from './autocomplete.ts';
import { extractPlayableQuery, requestPlay } from './playRequest.ts';

describe('extractPlayableQuery', () => {
	it('본문에 링크가 있으면 다른 글보다 링크를 먼저 뽑고 끝 구두점을 떼요', () => {
		expect(
			extractPlayableQuery({
				content: '이 노래 들어봐 https://youtu.be/dQw4w9WgXcQ!',
				embeds: []
			})
		).toBe('https://youtu.be/dQw4w9WgXcQ');
	});

	it('본문에 링크가 없으면 임베드 URL을 써요', () => {
		expect(
			extractPlayableQuery({
				content: '',
				embeds: [{ url: 'https://open.spotify.com/track/abc' } as never]
			})
		).toBe('https://open.spotify.com/track/abc');
	});

	it('링크가 없으면 멘션과 커스텀 이모지를 뺀 본문 텍스트를 곡 제목으로 써요', () => {
		expect(
			extractPlayableQuery({
				content: '<@12345> <:note:999> 요루시카 봄도둑',
				embeds: []
			})
		).toBe('요루시카 봄도둑');
	});

	it('비어 있거나 멘션만 있으면 null이에요', () => {
		expect(extractPlayableQuery({ content: '   ', embeds: [] })).toBeNull();
		expect(extractPlayableQuery({ content: '<@12345> <#99999>', embeds: [] })).toBeNull();
	});
});

describe('고정 패널 채널의 재생 명령', () => {
	it.each([
		['panel', [MessageFlags.Ephemeral]],
		['chat', []]
	])('%s 채널에서 쓰면 답장 공개 범위를 맞춰요', async (channelId, flags) => {
		Object.assign(container, {
			guildService: { getGuild: async () => ({ panelChannelId: 'panel' }) },
			playlistPlayback: { playSavedTracks: async () => '' },
			playlistService: {
				getPlaylistById: async () => ({ id: 'p1', name: 'n' }),
				getPlaylistTracks: async () => ({ tracks: [] })
			}
		});
		const interaction = { isCommand: () => true, channelId, guildId: 'g', user: { id: 'u' }, deferReply: vi.fn(), editReply: vi.fn() };
		await requestPlay(interaction as never, { query: savedPlaylistQuery('p1') });
		expect(interaction.deferReply).toHaveBeenCalledWith({ flags });
	});
});

describe('저장한 플레이리스트 재생', () => {
	const playSavedTracks = vi.fn(async () => '다 넣었어요.');
	const playSavedTracksProgressive = vi.fn(async () => ({ message: '나머지는 이어서 추가할게요.', queued: 5, total: 600 }));
	const editReply = vi.fn(async (_payload: unknown) => ({}));

	async function play(count: number, name = '출근길') {
		const playlist = { id: 'p1', name };
		Object.assign(container, {
			playlistPlayback: { playSavedTracks, playSavedTracksProgressive },
			playlistService: {
				getPlaylistById: async () => playlist,
				getPlaylistTracks: async () => ({ playlist, tracks: Array.from({ length: count }, (_, index) => ({ id: `${index}` })) })
			}
		});
		const interaction = { isCommand: () => true, isChatInputCommand: () => true, user: { id: 'u' }, deferReply: vi.fn(), editReply };
		await requestPlay(interaction as never, { query: savedPlaylistQuery('p1') });
		return JSON.stringify(editReply.mock.calls.at(-1)![0]);
	}

	beforeEach(() => vi.clearAllMocks());

	it('짧은 목록은 다 넣고 결과를 알려줘요', async () => {
		expect(await play(20)).toContain('다 넣었어요.');
		expect(playSavedTracksProgressive).not.toHaveBeenCalled();
	});

	it('가져온 긴 목록은 첫 묶음부터 틀고 나머지를 이어 붙여요', async () => {
		expect(await play(600)).toContain('이어서 추가할게요');
		expect(playSavedTracks).not.toHaveBeenCalled();
	});

	it('목록 이름으로 링크를 만들 수 없어요', async () => {
		expect(await play(1, '[무료 니트로](https://evil.example)')).not.toMatch(/[^\\]\[무료/);
	});
});
