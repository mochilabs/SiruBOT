import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Track } from 'lavalink-client';
import type { CustomPlayer } from '../lavalink/player/customPlayer.ts';
import { TTS_CLIP_REQUESTER_ID } from '../lavalink/requester.ts';
import { createMusicSettingsSync, type GuildMusicLiveSettings, type MusicSettingsSyncDeps } from './settingsSync.ts';

function makeTrack(id = 'track-1', requesterId: string | null = 'user-1'): Track {
	return {
		encoded: `enc-${id}`,
		requester: requesterId ? { id: requesterId, username: 'u' } : null,
		info: { identifier: id, title: `Song ${id}`, author: 'Artist', duration: 180_000, isStream: false, isSeekable: true, sourceName: 'youtube' }
	} as unknown as Track;
}

function makePlayer(overrides: Partial<Record<string, unknown>> = {}): CustomPlayer {
	const data = new Map<string, unknown>();
	const base = {
		guildId: 'guild-1',
		playing: true,
		paused: false,
		volume: 100,
		repeatMode: 'off',
		textChannelId: 'text-1',
		messageId: 'msg-1',
		controller: { id: 'msg-1' },
		queue: {
			current: makeTrack(),
			tracks: [] as Track[],
			utils: { save: vi.fn(async () => undefined) }
		},
		getData: (key: string) => data.get(key),
		setData: (key: string, value: unknown) => data.set(key, value),
		setVolume: vi.fn(async function (this: { volume: number }, volume: number) {
			this.volume = volume;
		}),
		setRepeatMode: vi.fn(async function (this: { repeatMode: string }, mode: string) {
			this.repeatMode = mode;
		}),
		...overrides
	};
	return base as unknown as CustomPlayer;
}

describe('music settings live sync', () => {
	let guildSettings: GuildMusicLiveSettings;
	let currentPlayer: CustomPlayer | undefined;
	let deps: MusicSettingsSyncDeps;

	beforeEach(() => {
		guildSettings = { repeat: 'off', related: false, volume: 100, enableController: true };
		currentPlayer = makePlayer();
		deps = {
			logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
			getPlayer: vi.fn(() => currentPlayer),
			getGuildSettings: vi.fn(async () => ({ ...guildSettings })),
			isPinnedPanelChannel: vi.fn(async () => false),
			mixer: {
				pushCrossfadeConfig: vi.fn(async () => undefined),
				preloadUpcoming: vi.fn(async () => undefined)
			},
			sponsorBlock: {
				refreshSettings: vi.fn(async () => undefined)
			},
			related: {
				queueUpfront: vi.fn(async () => null),
				removeStale: vi.fn(async () => 0)
			},
			notifier: {
				sendController: vi.fn(async () => undefined),
				deleteController: vi.fn(async () => undefined),
				updateController: vi.fn()
			},
			savePlayer: vi.fn(async () => undefined),
			publishPlayerState: vi.fn()
		};
	});

	it('활성 플레이어가 없으면 DB를 읽지 않고 조용히 종료해요', async () => {
		currentPlayer = undefined;
		const sync = createMusicSettingsSync(deps);
		await sync.syncFromInvalidation('guild-1', ['repeat', 'volume'], 'music');
		expect(deps.getGuildSettings).not.toHaveBeenCalled();
	});

	it('음악 라이브 설정이 아닌 키만 바뀌면 플레이어에 손대지 않아요', async () => {
		const sync = createMusicSettingsSync(deps);
		await sync.syncFromInvalidation('guild-1', ['countingEnabled', 'flightEnabled']);
		expect(deps.getGuildSettings).not.toHaveBeenCalled();
		expect(deps.mixer.pushCrossfadeConfig).not.toHaveBeenCalled();
	});

	it('볼륨이 바뀌면 player.setVolume과 상태 발행·컨트롤러 갱신·저장을 즉시 실행해요', async () => {
		guildSettings.volume = 65;
		const sync = createMusicSettingsSync(deps);
		await sync.syncFromInvalidation('guild-1', ['volume'], 'music');

		expect(currentPlayer!.setVolume).toHaveBeenCalledWith(65);
		expect(deps.savePlayer).toHaveBeenCalledWith(currentPlayer);
		expect(deps.publishPlayerState).toHaveBeenCalledWith(currentPlayer, 'settingsSync');
		expect(deps.notifier.updateController).toHaveBeenCalledWith(currentPlayer);
	});

	it('볼륨이 이미 같으면 Lavalink 호출과 발행을 건너뛰어요', async () => {
		guildSettings.volume = 100;
		const sync = createMusicSettingsSync(deps);
		await sync.syncFromInvalidation('guild-1', ['volume'], 'music');

		expect(currentPlayer!.setVolume).not.toHaveBeenCalled();
		expect(deps.publishPlayerState).not.toHaveBeenCalled();
		expect(deps.notifier.updateController).not.toHaveBeenCalled();
	});

	it('고정 패널 가사를 켜고 끄면 패널만 다시 그려요', async () => {
		const sync = createMusicSettingsSync(deps);
		await sync.syncFromInvalidation('guild-1', ['panelLyrics'], 'music');
		expect(deps.notifier.updateController).toHaveBeenCalledWith(currentPlayer);
		expect(deps.mixer.preloadUpcoming).not.toHaveBeenCalled();
		expect(deps.savePlayer).not.toHaveBeenCalled();
	});

	it('반복 모드를 off→track으로 바꾸면 추천곡을 비우고 믹서 예열과 상태를 갱신해요', async () => {
		guildSettings.repeat = 'track';
		vi.mocked(deps.related.removeStale).mockResolvedValueOnce(1);
		const sync = createMusicSettingsSync(deps);
		await sync.syncFromInvalidation('guild-1', ['repeat'], 'music');

		expect(currentPlayer!.setRepeatMode).toHaveBeenCalledWith('track');
		expect(deps.related.removeStale).toHaveBeenCalledWith(currentPlayer);
		expect(currentPlayer!.queue.utils.save).toHaveBeenCalled();
		expect(deps.mixer.preloadUpcoming).toHaveBeenCalledWith(currentPlayer, { force: true });
		expect(deps.publishPlayerState).toHaveBeenCalledWith(currentPlayer, 'settingsSync');
		expect(deps.notifier.updateController).toHaveBeenCalledWith(currentPlayer);
	});

	it('일시정지 상태에서 반복 모드를 track→off로 바꾸고 related=true면 추천곡을 미리 준비해요', async () => {
		currentPlayer = makePlayer({ playing: false, paused: true, repeatMode: 'track' });
		guildSettings.repeat = 'off';
		guildSettings.related = true;
		const sync = createMusicSettingsSync(deps);
		await sync.syncFromInvalidation('guild-1', ['repeat'], 'music');

		expect(currentPlayer!.setRepeatMode).toHaveBeenCalledWith('off');
		expect(deps.related.queueUpfront).toHaveBeenCalledWith(currentPlayer, currentPlayer!.queue.current);
		expect(deps.mixer.preloadUpcoming).toHaveBeenCalledWith(currentPlayer, { force: true });
		expect(deps.publishPlayerState).toHaveBeenCalledWith(currentPlayer, 'settingsSync');
	});

	it('related를 끄면 대기 중인 추천곡만 제거하고 믹서·컨트롤러·상태를 갱신해요', async () => {
		guildSettings.related = false;
		vi.mocked(deps.related.removeStale).mockResolvedValueOnce(1);
		const sync = createMusicSettingsSync(deps);
		await sync.syncFromInvalidation('guild-1', ['related'], 'music');

		expect(deps.related.removeStale).toHaveBeenCalledWith(currentPlayer);
		expect(currentPlayer!.queue.utils.save).toHaveBeenCalled();
		expect(deps.mixer.preloadUpcoming).toHaveBeenCalledWith(currentPlayer, { force: true });
		expect(deps.notifier.updateController).toHaveBeenCalledWith(currentPlayer);
		expect(deps.publishPlayerState).toHaveBeenCalledWith(currentPlayer, 'settingsSync');
	});

	it('단독 TTS 클립 재생 중에는 related 사전 추가와 컨트롤러 전송을 하지 않아요', async () => {
		currentPlayer = makePlayer({
			controller: null,
			messageId: null,
			queue: { current: makeTrack('tts-1', TTS_CLIP_REQUESTER_ID), tracks: [], utils: { save: vi.fn() } }
		});
		guildSettings.related = true;
		guildSettings.enableController = true;
		const sync = createMusicSettingsSync(deps);
		await sync.syncFromInvalidation('guild-1', ['related', 'enableController'], 'music');

		expect(deps.related.queueUpfront).not.toHaveBeenCalled();
		expect(deps.notifier.sendController).not.toHaveBeenCalled();
	});

	it('enableController를 끄면 일반 채널 컨트롤러는 삭제하지만 고정 패널은 유지해요', async () => {
		guildSettings.enableController = false;
		const sync = createMusicSettingsSync(deps);

		vi.mocked(deps.isPinnedPanelChannel).mockResolvedValueOnce(false);
		await sync.syncFromInvalidation('guild-1', ['enableController'], 'music');
		expect(deps.notifier.deleteController).toHaveBeenCalledTimes(1);

		vi.mocked(deps.isPinnedPanelChannel).mockResolvedValueOnce(true);
		await sync.syncFromInvalidation('guild-1', ['enableController'], 'music');
		expect(deps.notifier.deleteController).toHaveBeenCalledTimes(1);
	});

	it('enableController를 켜고 컨트롤러가 없으면 현재 곡에 즉시 전송해요', async () => {
		currentPlayer = makePlayer({ controller: null, messageId: null });
		guildSettings.enableController = true;
		const sync = createMusicSettingsSync(deps);
		await sync.syncFromInvalidation('guild-1', ['enableController'], 'music');

		expect(deps.notifier.sendController).toHaveBeenCalledWith(currentPlayer);
	});

	it('SponsorBlock 설정이 바뀌면 refreshSettings를 호출해요', async () => {
		const sync = createMusicSettingsSync(deps);
		await sync.syncFromInvalidation('guild-1', ['sponsorBlockSegments'], 'music');

		expect(deps.sponsorBlock.refreshSettings).toHaveBeenCalledWith(currentPlayer);
	});

	it('구버전 reason=mixer 페이로드(changedKeys 없음)도 믹서·SponsorBlock·예열을 순서대로 적용해요', async () => {
		const order: string[] = [];
		vi.mocked(deps.mixer.pushCrossfadeConfig).mockImplementation(async () => {
			order.push('push');
		});
		vi.mocked(deps.sponsorBlock.refreshSettings).mockImplementation(async () => {
			order.push('sb');
		});
		vi.mocked(deps.mixer.preloadUpcoming).mockImplementation(async () => {
			order.push('preload');
		});

		const sync = createMusicSettingsSync(deps);
		await sync.syncFromInvalidation('guild-1', undefined, 'mixer');

		expect(order).toEqual(['push', 'sb', 'preload']);
	});

	it('DB 조회 중 플레이어가 파괴 상태가 되면 아무 변경도 적용하지 않아요', async () => {
		guildSettings.volume = 50;
		const pending = Promise.withResolvers<GuildMusicLiveSettings>();
		vi.mocked(deps.getGuildSettings).mockReturnValueOnce(pending.promise);

		const sync = createMusicSettingsSync(deps);
		const run = sync.syncFromInvalidation('guild-1', ['volume'], 'music');
		currentPlayer!.setData('internal_destroystatus', true);
		pending.resolve({ ...guildSettings });
		await run;

		expect(currentPlayer!.setVolume).not.toHaveBeenCalled();
		expect(deps.publishPlayerState).not.toHaveBeenCalled();
		expect(deps.savePlayer).not.toHaveBeenCalled();
	});

	it('같은 길드의 연속 무효화는 순서를 지켜 직렬 실행해요', async () => {
		const events: string[] = [];
		const firstSettings = Promise.withResolvers<GuildMusicLiveSettings>();
		vi.mocked(deps.getGuildSettings)
			.mockReturnValueOnce(firstSettings.promise)
			.mockResolvedValueOnce({ ...guildSettings, volume: 40 });
		vi.mocked(currentPlayer!.setVolume).mockImplementation(async (v) => {
			events.push(`vol:${v}`);
			currentPlayer!.volume = v;
			return currentPlayer!;
		});

		const sync = createMusicSettingsSync(deps);
		const first = sync.syncFromInvalidation('guild-1', ['volume'], 'music');
		const second = sync.syncFromInvalidation('guild-1', ['volume'], 'music');
		firstSettings.resolve({ ...guildSettings, volume: 80 });
		await Promise.all([first, second]);

		expect(events).toEqual(['vol:80', 'vol:40']);
	});
});
