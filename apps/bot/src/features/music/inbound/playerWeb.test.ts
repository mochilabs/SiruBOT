import { container } from '@sapphire/framework';
import { PermissionsBitField } from 'discord.js';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { MixerRequestError } from '../lavalink/mixerProtocol.ts';

import { AppError } from '../../../lib/appError.ts';
import { commandLabel } from '../../../lib/commandMention.ts';
import type { RedisRuntime } from '../../../lib/redisResponder.ts';
import { createPlayerWebResponder, toWebPlayerError } from './playerWeb.ts';
import { MUSIC_ACCESS_MESSAGES } from '../application/access.ts';
import { createMusicPlay } from '../application/play.ts';
import { PLAYER_WEB_REQUEST_CHANNEL } from '@sirubot/utils';
import { createRedisSigning, wrapRedisMessage } from '@sirubot/utils/redisEnvelope';
vi.mock('../../../services/guildSettings/playback.ts', async (orig) => ({
	...(await orig()),
	getDJRole: vi.fn().mockResolvedValue(null)
}));

const harness = {
	receive: null as null | ((raw: string) => void)
};
function start(logger: RedisRuntime['logger'], publish: Mock, signingKey = '') {
	const binding = createPlayerWebResponder();
	const runtime: RedisRuntime = {
		logger,
		signing: createRedisSigning(signingKey),
		publisher: { publish: publish as RedisRuntime['publisher']['publish'] },
		resolveGuild: (id) => container.client.guilds.cache.get(id)
	};
	harness.receive = (raw) => void binding.handle(raw, runtime);
}
vi.mock('../discord/views/play.ts', () => ({}));
vi.mock('../../../services/guildSettings/channels.ts', async (orig) => ({
	...(await orig()),
	getPanelChannel: vi.fn().mockResolvedValue('text')
}));

const memberBase = { id: 'user', guild: { id: 'guild' }, roles: { cache: new Map() }, voice: { channelId: null, channel: null } };

describe('toWebPlayerError', () => {
	it.each([null, '123456789012345678'])('DJ 안내에서 디스코드 멘션, 이모지, 투표 안내를 빼요 (역할 %s)', (djRoleId) => {
		const error = new AppError('forbidden', MUSIC_ACCESS_MESSAGES.djOnly(djRoleId, { skipping: true }));
		expect(toWebPlayerError(error)).toBe('DJ 역할이 있거나 음성 채널에 혼자 있을 때만 할 수 있어요.');
	});

	it('같은 음성 채널 안내에서 채널 멘션이 든 문장을 빼요', () => {
		const error = new AppError('forbidden', MUSIC_ACCESS_MESSAGES.sameVoiceRequired('123456789012345678'));
		expect(toWebPlayerError(error)).toBe('시루와 같은 음성 채널에 들어와 주세요.');
	});

	it('곡이 없다는 안내에서 디스코드 명령을 빼요', () => {
		expect(toWebPlayerError(new AppError('not_found', MUSIC_ACCESS_MESSAGES.noSong()))).toBe('현재 곡이 없어요. 먼저 곡을 추가해 주세요.');
		expect(toWebPlayerError(new AppError('not_found', `이어 재생할 곡이 없어요. ${commandLabel('play', '으로/로')} 곡을 추가해 주세요.`))).toBe(
			'이어 재생할 곡이 없어요. 먼저 곡을 추가해 주세요.'
		);
	});
});

describe('web player permissions', () => {
	beforeEach(() => {
		vi.restoreAllMocks();
	});
	it.each([
		['manager', PermissionsBitField.Flags.ManageGuild, null, null, { canControl: true, canPlay: false, inVoice: false }],
		['administrator', PermissionsBitField.Flags.Administrator, null, null, { canControl: true, canPlay: false, inVoice: false }],
		['member', 0n, null, null, { canControl: false, canPlay: false, inVoice: false }],
		['remote manager', PermissionsBitField.Flags.ManageGuild, null, 'vc-bot', { canControl: true, canPlay: true, inVoice: false }],
		['member in the bot channel', 0n, 'vc-bot', 'vc-bot', { canControl: true, canPlay: true, inVoice: true }],
		['member in another channel', 0n, 'vc-other', 'vc-bot', { canControl: false, canPlay: false, inVoice: true }]
	])('responds to voice context for a real %s permission object without throwing', async (_, flags, memberChannel, botChannel, voice) => {
		const publish = vi.fn();
		const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() };
		const member = {
			...memberBase,
			voice: { channelId: memberChannel, channel: memberChannel ? { members: { filter: () => ({ size: 2 }) } } : null },
			permissions: new PermissionsBitField(flags)
		};
		Object.assign(container, {
			client: {
				guilds: {
					cache: new Map([
						[
							'guild',
							{
								id: 'guild',
								members: { cache: new Map([['user', member]]), me: { voice: { channelId: botChannel } } },
								channels: { cache: new Map([['text', {}]]) }
							}
						]
					])
				}
			},
			audio: { getPlayer: vi.fn().mockReturnValue(null) },
			guildService: {}
		});
		start(logger, publish);
		harness.receive!(
			JSON.stringify({ requestId: 'ecbbfba6-987c-46fa-b7b2-49f517db1c1e', guildId: 'guild', userId: 'user', kind: 'voice-context' })
		);
		await vi.waitFor(() => expect(publish).toHaveBeenCalledOnce());
		expect(publish.mock.calls[0][1]).toMatchObject({ voice });
		expect(logger.error).not.toHaveBeenCalled();
	});
	it.each(['search', 'play', 'control'] as const)('checks real permissions before %s without the generic exception', async (kind) => {
		const publish = vi.fn();
		const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() };
		const member = { ...memberBase, permissions: new PermissionsBitField(PermissionsBitField.Flags.ManageGuild) };
		Object.assign(container, {
			client: {
				guilds: {
					cache: new Map([
						['guild', { id: 'guild', members: { cache: new Map([['user', member]]) }, channels: { cache: new Map([['text', {}]]) } }]
					])
				}
			},
			audio: { getPlayer: vi.fn().mockReturnValue(null) },
			music: { skipNow: vi.fn().mockRejectedValue(new AppError('not_found', '현재 곡이 없어요.')) },
			musicPlay: createMusicPlay({
				access: { getBotVoiceChannelId: () => null, getDjRoleId: async () => null },
				getOrCreatePlayer: vi.fn(),
				searchWithoutPlayer: vi.fn(),
				connect: vi.fn(),
				enqueue: vi.fn(),
				ensurePlayback: vi.fn()
			}),
			guildService: { getGuild: vi.fn().mockResolvedValue({ pinnedChannelId: null, djRoleId: null }) }
		});
		start(logger, publish);
		harness.receive!(
			JSON.stringify({
				requestId: 'ecbbfba6-987c-46fa-b7b2-49f517db1c1e',
				guildId: 'guild',
				userId: 'user',
				kind,
				...(kind === 'search' ? { query: 'test' } : kind === 'play' ? { uri: 'https://example.com/track' } : { action: 'skip' })
			})
		);
		await vi.waitFor(() => expect(publish).toHaveBeenCalledOnce());
		expect(publish.mock.calls[0][1].error).not.toContain('처리 중 오류가 발생');
		expect(logger.error).not.toHaveBeenCalled();
	});
	it('rejects unsigned requests and accepts signed ones when the signing key is set', async () => {
		const publish = vi.fn();
		const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() };
		const member = { ...memberBase, permissions: new PermissionsBitField(PermissionsBitField.Flags.ManageGuild) };
		Object.assign(container, {
			client: {
				guilds: {
					cache: new Map([
						['guild', { id: 'guild', members: { cache: new Map([['user', member]]) }, channels: { cache: new Map([['text', {}]]) } }]
					])
				}
			},
			audio: { getPlayer: vi.fn().mockReturnValue(null) },
			guildService: {}
		});
		start(logger, publish, 'test-key');
		const payload = { requestId: 'ecbbfba6-987c-46fa-b7b2-49f517db1c1e', guildId: 'guild', userId: 'user', kind: 'voice-context' };

		harness.receive!(JSON.stringify(payload));
		await vi.waitFor(() => expect(logger.warn).toHaveBeenCalledWith('웹 플레이어 요청 거부: 서명 검증 실패 (malformed)'));
		expect(publish).not.toHaveBeenCalled();

		harness.receive!(wrapRedisMessage(createRedisSigning('test-key'), PLAYER_WEB_REQUEST_CHANNEL, payload));
		await vi.waitFor(() => expect(publish).toHaveBeenCalledOnce());
	});

	it('kind별 상세 스키마가 어긋나면 요청 형식 안내로 응답해요 (타임아웃 대신)', async () => {
		const publish = vi.fn();
		const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() };
		Object.assign(container, {
			client: {
				guilds: { cache: new Map([['guild', { id: 'guild', members: { cache: new Map() }, channels: { cache: new Map([['text', {}]]) } }]]) }
			},
			guildService: {}
		});
		start(logger, publish);
		harness.receive!(JSON.stringify({ requestId: 'ecbbfba6-987c-46fa-b7b2-49f517db1c1e', guildId: 'guild', userId: 'user', kind: 'search' }));
		await vi.waitFor(() => expect(publish).toHaveBeenCalledOnce());
		expect(publish.mock.calls[0][0]).toBe('sirubot:player-web:response');
		expect(publish.mock.calls[0][1]).toEqual({
			requestId: 'ecbbfba6-987c-46fa-b7b2-49f517db1c1e',
			guildId: 'guild',
			kind: 'search',
			error: '요청을 처리하지 못했어요. 새로고침한 뒤 다시 시도해 주세요.'
		});
	});

	it('보유하지 않은 길드의 요청은 응답하지 않아요', async () => {
		const publish = vi.fn();
		const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() };
		Object.assign(container, { client: { guilds: { cache: new Map() } } });
		start(logger, publish);
		harness.receive!(
			JSON.stringify({ requestId: 'ecbbfba6-987c-46fa-b7b2-49f517db1c1e', guildId: 'other', userId: 'user', kind: 'voice-context' })
		);
		await new Promise((resolve) => setTimeout(resolve, 5));
		expect(publish).not.toHaveBeenCalled();
	});

	describe('control (공용 음악 제어 유스케이스 경유)', () => {
		const REQUEST_ID = 'ecbbfba6-987c-46fa-b7b2-49f517db1c1e';

		async function control(request: Record<string, unknown>, music: Record<string, unknown>, player: unknown = null) {
			const publish = vi.fn();
			const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() };
			const member = { ...memberBase, permissions: new PermissionsBitField(0n) };
			Object.assign(container, {
				client: {
					guilds: {
						cache: new Map([
							['guild', { id: 'guild', members: { cache: new Map([['user', member]]) }, channels: { cache: new Map([['text', {}]]) } }]
						])
					}
				},
				audio: { getPlayer: vi.fn().mockReturnValue(player) },
				guildService: {},
				music
			});
			start(logger, publish);
			harness.receive!(JSON.stringify({ requestId: REQUEST_ID, guildId: 'guild', userId: 'user', kind: 'control', ...request }));
			await vi.waitFor(() => expect(publish).toHaveBeenCalledOnce());
			return { response: publish.mock.calls[0][1], logger };
		}

		it('volume은 일반 멤버의 요청도 유스케이스에 맡기고 성공 응답을 보내요 (관리 권한 선검사 없음)', async () => {
			const setVolume = vi.fn().mockResolvedValue({ volume: 90, playing: true });
			const { response, logger } = await control({ action: 'volume', value: 90 }, { setVolume });
			expect(setVolume).toHaveBeenCalledWith(expect.objectContaining({ guildId: 'guild', userId: 'user' }), 90);
			expect(response.error).toBeUndefined();
			expect(logger.error).not.toHaveBeenCalled();
		});

		it('skip은 즉시 건너뛰기 유스케이스 하나만 호출하고 성공 응답을 보내요 (투표·관리 권한 선검사 없음)', async () => {
			const skipNow = vi.fn().mockResolvedValue({ skipped: true });
			const { response } = await control({ action: 'skip' }, { skipNow });
			expect(skipNow).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ guildId: 'guild', userId: 'user' }));
			expect(response.error).toBeUndefined();
		});

		it('skip의 거절은 앱 이모지 마크업을 뗀 안내 문구로 응답해요', async () => {
			const skipNow = vi.fn().mockRejectedValue(new AppError('not_found', '<:error:1> 대기열에 곡이 없어요.'));
			const { response, logger } = await control({ action: 'skip' }, { skipNow });
			expect(response.error).toBe('대기열에 곡이 없어요.');
			expect(logger.error).not.toHaveBeenCalled();
		});

		it.each(['pause', 'resume', 'stop'] as const)('%s는 해당 유스케이스 하나만 호출하고 성공 응답을 보내요', async (action) => {
			const music = {
				pause: vi.fn().mockResolvedValue({ paused: true }),
				resume: vi.fn().mockResolvedValue({ resumed: true }),
				stop: vi.fn().mockResolvedValue({ stopped: true })
			};
			const { response } = await control({ action }, music);
			expect(music[action]).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ guildId: 'guild', userId: 'user' }));
			expect(response.error).toBeUndefined();
		});

		it.each([
			['off', 'track'],
			['track', 'queue'],
			['queue', 'off']
		])('repeat는 플레이어의 반복 모드가 %s이면 %s로 순환시켜요', async (current, expected) => {
			const setRepeat = vi.fn().mockResolvedValue({ mode: expected, playing: true });
			const { response } = await control({ action: 'repeat' }, { setRepeat }, { repeatMode: current });
			expect(setRepeat).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ guildId: 'guild' }), expected);
			expect(response.error).toBeUndefined();
		});

		it('유스케이스의 AppError는 앱 이모지 마크업을 뗀 같은 안내 문구로 응답해요', async () => {
			const setVolume = vi.fn().mockRejectedValue(new AppError('forbidden', '<:link:123> 시루와 같은 음성 채널에 들어와 주세요.'));
			const { response, logger } = await control({ action: 'volume', value: 90 }, { setVolume });
			expect(response.error).toBe('시루와 같은 음성 채널에 들어와 주세요.');
			expect(logger.error).not.toHaveBeenCalled();
		});

		it('queue-move 등 대기열 조작을 container.queueControl에 위임해요', async () => {
			const publish = vi.fn();
			const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() };
			const member = { ...memberBase, permissions: new PermissionsBitField(PermissionsBitField.Flags.ManageGuild) };
			const queueControl = { move: vi.fn().mockResolvedValue({ track: {}, from: 1, to: 3 }) };
			Object.assign(container, {
				client: {
					guilds: {
						cache: new Map([
							['guild', { id: 'guild', members: { cache: new Map([['user', member]]) }, channels: { cache: new Map([['text', {}]]) } }]
						])
					}
				},
				queueControl,
				guildService: {}
			});
			start(logger, publish);
			harness.receive!(
				JSON.stringify({ requestId: REQUEST_ID, guildId: 'guild', userId: 'user', kind: 'control', action: 'queue-move', from: 0, to: 2 })
			);
			await vi.waitFor(() => expect(publish).toHaveBeenCalledOnce());
			expect(queueControl.move).toHaveBeenCalledWith(expect.objectContaining({ guildId: 'guild', userId: 'user' }), 0, 2, {
				source: 'playerWeb'
			});
			expect(publish.mock.calls[0][1].error).toBeUndefined();
		});

		it('대기열 조작은 곡 uid를 함께 넘겨요', async () => {
			const queueControl = { move: vi.fn().mockResolvedValue({}), remove: vi.fn().mockResolvedValue({}) };
			const skipNow = vi.fn().mockResolvedValue({ skipped: true });
			Object.assign(container, { queueControl });

			await control({ action: 'queue-remove', index: 1, uid: 'uid-b' }, {});
			await control({ action: 'queue-move', from: 2, to: 1, uid: 'uid-c', toUid: 'uid-b' }, {});
			await control({ action: 'queue-jump', index: 1, uid: 'uid-b' }, { skipNow });

			expect(queueControl.remove).toHaveBeenCalledWith(expect.anything(), 1, { source: 'playerWeb', uid: 'uid-b' });
			expect(queueControl.move).toHaveBeenCalledWith(expect.anything(), 2, 1, { source: 'playerWeb', uid: 'uid-c', toUid: 'uid-b' });
			expect(skipNow).toHaveBeenCalledWith(expect.anything(), { to: 2, uid: 'uid-b' });
		});

		it('공간 음향 변경을 넘기고, 음악 서버가 지원하지 않으면 이유를 알려 줘요', async () => {
			const setSpatial = vi.fn().mockResolvedValue({});
			Object.assign(container, { filters: { setSpatial }, logger: { warn: vi.fn() } });

			const applied = await control({ action: 'filter-spatial', spatial: { enabled: true, sound: 'aura' } }, {});
			expect(applied.response.error).toBeUndefined();
			expect(setSpatial).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ guildId: 'guild', userId: 'user' }), {
				enabled: true,
				sound: 'aura'
			});

			setSpatial.mockRejectedValueOnce(new MixerRequestError(501, 'not supported'));
			const unsupported = await control({ action: 'filter-spatial', spatial: { enabled: true } }, {});
			expect(unsupported.response.error).toContain('아직 지원하지 않아요');

			setSpatial.mockRejectedValueOnce(new MixerRequestError(500, 'boom'));
			const failed = await control({ action: 'filter-spatial', spatial: { enabled: true } }, {});
			expect(failed.response.error).toContain('잠시 후 다시 시도해 주세요');
		});

		it('filter 제어 액션들을 container.filters에 위임해요', async () => {
			const filters = {
				setToggles: vi.fn().mockResolvedValue({}),
				setEq: vi.fn().mockResolvedValue({}),
				applyBuiltinEqPreset: vi.fn().mockResolvedValue({}),
				applyUserEqPreset: vi.fn().mockResolvedValue({}),
				reset: vi.fn().mockResolvedValue({})
			};
			Object.assign(container, { filters });

			const bands = [1, 2, 0, 0, -1, 0, 0, 0, 0, 3];
			const userPresetId = 'ecbbfba6-987c-46fa-b7b2-49f517db1c1e';

			const r1 = await control({ action: 'filter-toggles', toggles: ['karaoke'] }, {});
			expect(r1.response.error).toBeUndefined();
			expect(filters.setToggles).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ guildId: 'guild', userId: 'user' }), ['karaoke']);

			const r2 = await control({ action: 'filter-eq', bands }, {});
			expect(r2.response.error).toBeUndefined();
			expect(filters.setEq).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ guildId: 'guild', userId: 'user' }), bands);

			const r3 = await control({ action: 'filter-preset-builtin', presetId: 'bass' }, {});
			expect(r3.response.error).toBeUndefined();
			expect(filters.applyBuiltinEqPreset).toHaveBeenCalledExactlyOnceWith(
				expect.objectContaining({ guildId: 'guild', userId: 'user' }),
				'bass'
			);

			const r4 = await control({ action: 'filter-preset-user', presetId: userPresetId }, {});
			expect(r4.response.error).toBeUndefined();
			expect(filters.applyUserEqPreset).toHaveBeenCalledExactlyOnceWith(
				expect.objectContaining({ guildId: 'guild', userId: 'user' }),
				userPresetId
			);

			const r5 = await control({ action: 'filter-reset' }, {});
			expect(r5.response.error).toBeUndefined();
			expect(filters.reset).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ guildId: 'guild', userId: 'user' }));
		});
	});

	it('filter-preset-save는 presetId를 id로 매핑해 기존 프리셋 덮어쓰기를 지원해요', async () => {
		const publish = vi.fn();
		const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() };
		const member = { ...memberBase, permissions: new PermissionsBitField(PermissionsBitField.Flags.ManageGuild) };
		const presetId = 'ecbbfba6-987c-46fa-b7b2-49f517db1c1e';
		const bands = Array(10).fill(1.5);
		const filters = {
			saveUserEqPreset: vi.fn().mockResolvedValue({ id: presetId, name: '내 프리셋', bands })
		};
		Object.assign(container, {
			client: {
				guilds: {
					cache: new Map([
						['guild', { id: 'guild', members: { cache: new Map([['user', member]]) }, channels: { cache: new Map([['text', {}]]) } }]
					])
				}
			},
			filters,
			guildService: {}
		});
		start(logger, publish);
		harness.receive!(
			JSON.stringify({
				requestId: 'ecbbfba6-987c-46fa-b7b2-49f517db1c1e',
				guildId: 'guild',
				userId: 'user',
				kind: 'filter-preset-save',
				presetId,
				name: '내 프리셋',
				bands
			})
		);
		await vi.waitFor(() => expect(publish).toHaveBeenCalledOnce());
		expect(filters.saveUserEqPreset).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ guildId: 'guild', userId: 'user' }), {
			id: presetId,
			name: '내 프리셋',
			bands
		});
		expect(publish.mock.calls[0][1]).toMatchObject({ filterPreset: { id: presetId, name: '내 프리셋', bands } });
	});

	it.each([
		['started', true, { status: 'started', title: 'Song', count: 1 }],
		['queued', false, { status: 'queued', title: 'Song', count: 1, position: 2 }],
		['interrupting', false, { status: 'started', title: 'Song', count: 1 }]
	])('reports a %s play outcome so the dashboard can describe it', async (kind, wasIdle, play) => {
		const publish = vi.fn();
		const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() };
		const member = { ...memberBase, displayName: 'User', permissions: new PermissionsBitField(PermissionsBitField.Flags.ManageGuild) };
		const track = { info: { title: 'Song' } };
		const queued = wasIdle || kind === 'interrupting' ? [] : [{ info: { title: 'Other' } }, track];
		const player = { textChannelId: 'text', queue: { current: kind === 'interrupting' ? track : null, tracks: queued } };
		Object.assign(container, {
			client: {
				guilds: {
					cache: new Map([
						['guild', { id: 'guild', members: { cache: new Map([['user', member]]) }, channels: { cache: new Map([['text', {}]]) } }]
					])
				}
			},
			audio: { getPlayer: vi.fn().mockReturnValue(null) },
			musicPlay: { play: vi.fn().mockResolvedValue({ player, queued: [track], remaining: [], wasIdle, playlist: null }) },
			guildService: {}
		});
		start(logger, publish);
		harness.receive!(
			JSON.stringify({
				requestId: 'ecbbfba6-987c-46fa-b7b2-49f517db1c1e',
				guildId: 'guild',
				userId: 'user',
				kind: 'play',
				uri: 'https://example.com/track'
			})
		);
		await vi.waitFor(() => expect(publish).toHaveBeenCalledOnce());
		expect(publish.mock.calls[0][1]).toMatchObject({ play });
		expect(publish.mock.calls[0][1].error).toBeUndefined();
	});
	describe('play-playlist', () => {
		const playlistId = '6f1c0f7e-3b0d-4c5e-9d57-0f2f2f9c1a11';
		const setup = (opts: { owned?: boolean; voiceChannelId?: string | null; current?: boolean } = {}) => {
			const { owned = true, voiceChannelId = 'vc-bot', current = false } = opts;
			const publish = vi.fn();
			const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() };
			const member = {
				...memberBase,
				displayName: 'User',
				permissions: new PermissionsBitField(0n),
				voice: { channelId: voiceChannelId, channel: null }
			};
			const entries = [
				{ trackId: 'a', track: { title: 'A', url: 'https://example.com/a', source: 'youtube' } },
				{ trackId: 'b', track: { title: 'B', url: 'https://example.com/b', source: 'youtube' } }
			];
			const playlistTrack = { findMany: vi.fn().mockResolvedValue(entries) };
			const playlistPlayback = {
				playSavedTracksProgressive: vi.fn().mockResolvedValue({ message: 'ok', queued: 2, total: 2 }),
				isLoading: vi.fn().mockReturnValue(false)
			};
			Object.assign(container, {
				client: {
					guilds: {
						cache: new Map([
							[
								'guild',
								{
									id: 'guild',
									members: { cache: new Map([['user', member]]), me: { voice: { channelId: 'vc-bot' } } },
									channels: { cache: new Map([['text', {}]]) }
								}
							]
						])
					}
				},
				audio: { getPlayer: vi.fn().mockReturnValue(current ? { queue: { current: {} } } : null) },
				db: { playlist: { findFirst: vi.fn().mockResolvedValue(owned ? { id: playlistId, name: '내 목록' } : null) }, playlistTrack },
				playlistPlayback,
				guildService: {}
			});
			start(logger, publish);
			return { publish, playlistTrack, playlistPlayback };
		};
		const send = (extra: object = {}) =>
			JSON.stringify({
				requestId: 'ecbbfba6-987c-46fa-b7b2-49f517db1c1e',
				guildId: 'guild',
				userId: 'user',
				kind: 'play-playlist',
				playlistId,
				...extra
			});

		it('내 플레이리스트의 곡을 순서대로 대기열에 올리고 결과를 알려요', async () => {
			const { publish, playlistTrack, playlistPlayback } = setup();
			harness.receive!(send());
			await vi.waitFor(() => expect(publish).toHaveBeenCalledOnce());
			expect(playlistTrack.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { playlistId }, orderBy: { position: 'asc' } }));
			expect(playlistPlayback.playSavedTracksProgressive).toHaveBeenCalledOnce();
			expect(publish.mock.calls[0][1]).toMatchObject({ play: { status: 'started', title: '내 목록', count: 2 } });
		});

		it('곡을 골랐다면 고른 곡만 조회해요', async () => {
			const { publish, playlistTrack } = setup({ current: true });
			harness.receive!(send({ trackIds: ['b'] }));
			await vi.waitFor(() => expect(publish).toHaveBeenCalledOnce());
			expect(playlistTrack.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { playlistId, trackId: { in: ['b'] } } }));
			expect(publish.mock.calls[0][1]).toMatchObject({ play: { status: 'queued' } });
		});

		it('남의 플레이리스트는 재생하지 않아요', async () => {
			const { publish, playlistPlayback } = setup({ owned: false });
			harness.receive!(send());
			await vi.waitFor(() => expect(publish).toHaveBeenCalledOnce());
			expect(publish.mock.calls[0][1].error).toBeTruthy();
			expect(playlistPlayback.playSavedTracksProgressive).not.toHaveBeenCalled();
		});

		it('차트는 고른 순위까지만 넣고, 첫 곡만 찾아요', async () => {
			const { publish, playlistPlayback } = setup();
			const entries = [1, 2, 3, 4].map((rank) => ({ rank, title: `곡${rank}`, artist: '가수' }));
			const player = { node: {}, queue: { current: null } };
			const find = vi.fn(async () => ({ encoded: 'x' }));
			const createTracks = vi.fn(async (rest: unknown[]) => rest);
			const enqueueTrack = vi.fn();
			Object.assign(container, {
				crawler: { fetchChart: vi.fn(async () => ({ id: 'melon', fetchedAt: 1, entries })) },
				audio: { getPlayer: () => player },
				chartTracks: { find, createTracks },
				audioService: { enqueueTrack },
				playerNotifier: { updateController: vi.fn() }
			});
			Object.assign(playlistPlayback, {
				playSavedTracks: vi.fn(async (_context: unknown, tracks: { resolve(node: unknown, user: unknown): Promise<unknown> }[]) => {
					await tracks[0]!.resolve({}, {});
				})
			});
			harness.receive!(send({ kind: 'play-chart', chartId: 'melon', count: 3 }));
			await vi.waitFor(() => expect(publish).toHaveBeenCalledOnce());
			expect(publish.mock.calls[0][1]).toMatchObject({ play: { status: 'started', title: '멜론 TOP100', count: 3 } });
			expect(find).toHaveBeenCalledOnce();
			expect(enqueueTrack).toHaveBeenCalledExactlyOnceWith(player, entries.slice(1, 3));
		});

		it('음성 채널에 없으면 곡을 추가하지 않아요', async () => {
			const { publish, playlistPlayback } = setup({ voiceChannelId: null });
			harness.receive!(send());
			await vi.waitFor(() => expect(publish).toHaveBeenCalledOnce());
			expect(publish.mock.calls[0][1].error).toBeTruthy();
			expect(playlistPlayback.playSavedTracksProgressive).not.toHaveBeenCalled();
		});
	});
});
