import { BoundedMap } from '@sirubot/utils/boundedMap';
import type { Message } from 'discord.js';
import type { Track, UnresolvedTrack } from 'lavalink-client';
import type { AppLogger } from '../../../lib/appLogger.ts';
import type { Stoppable } from '../../../lib/lifecycle.ts';
import { isTtsClip, TTS_CLIP_REQUESTER_ID, type AudioService, type CustomPlayer, type MixerService } from '../../music/index.ts';
import { resolveTtsVoiceId, TtsError, type TtsService, type TtsStream } from './ttsService.ts';
import { redactTtsStreamUrls } from '../../../lib/ttsStreamUrl.ts';
import type { TtsPronunciationService } from './ttsPronunciation.ts';
import type { TtsAnnounceMode } from '../../../services/guildSettings/playback.ts';
import { isChannelToggleActiveAnywhere, type ChannelToggle } from '@sirubot/utils/guildSettingsContract';
import type { TtsChannel, TtsUserPreset } from './ttsUserSettings.ts';

export { preprocessTtsMessage, preprocessTtsText } from './chatTtsText.ts';

const TTS_USER_INTERVAL_MS = 3000;
export const TTS_MERGE_WINDOW_MS = 3000;
export const TTS_CLIP_MAX_CHARS = 200;
export const TTS_SOLO_QUEUE_MAX = 5;
export const TTS_OVERLAY_QUEUE_MAX = 5;
const TTS_GUILD_CONCURRENT_SYNTH = 2;
/** Re-prepare a queued clip whose router token expires within this window (TTL 60s, 5s grace after first GET). */
const TTS_STREAM_REFRESH_MARGIN_MS = 10_000;
export const TTS_GUILD_CHARS_PER_MIN = 1000;
export const TTS_USER_CHARS_PER_MIN = 300;

interface MergeBatch {
	parts: string[];
	startedAt: number;
	userId: string;
	timer: ReturnType<typeof setTimeout>;
	/** 발화 시작 시점의 사용자 프리셋 — 병합된 메시지는 이 값으로 합성한다 */
	preset?: TtsUserPreset;
	/** 병합 창을 연 메시지 id — 재시도 때 같은 토큰을 받도록 idempotency key로 써요 */
	messageId: string;
}

/** 한 번의 발화 요청 — 토큰이 만료되면 이 값으로 다시 prepare해요. */
interface TtsUtterance {
	text: string;
	userId: string;
	voiceId?: string;
	idempotencyKey?: string;
	channel: TtsChannel;
}

interface SoloClip {
	utterance: TtsUtterance;
	stream: TtsStream;
}

interface GuildTtsState {
	/** key: `${channelId}:${userId}` */
	batches: Map<string, MergeBatch>;
	/** key: userId — 같은 길드에서의 마지막 합성 시각 */
	lastSynthAt: Map<string, number>;
	charWindow: { start: number; chars: number };
	/** key: userId — 사용자당 분당 글자 창 */
	userWindows: Map<string, { start: number; chars: number }>;
	synthActive: number;
	synthWaiters: Array<() => void>;
	dispatchChain: Promise<void>;
	soloQueue: SoloClip[];
}

/** 채팅 TTS가 쓰는 의존성 — 플레이어 매니저(audio)는 setupAudio 뒤에 생겨서 getPlayer로 호출 시점에 읽어요 */
export interface ChatTtsSettingsPort {
	getTtsDuck: (guildId: string) => Promise<number>;
	getTtsAnnounceMode: (guildId: string) => Promise<TtsAnnounceMode>;
	getTtsSettings: (guildId: string) => Promise<ChannelToggle>;
}

export interface ChatTtsDeps {
	logger: AppLogger;
	tts: Pick<TtsService, 'prepare' | 'isEnabled'>;
	pronunciation: Pick<TtsPronunciationService, 'apply'>;
	mixer: Pick<MixerService, 'getState' | 'clearAnnounceQueue' | 'announce'>;
	playback: Pick<AudioService, 'ensurePlayback' | 'getOrCreatePlayer' | 'connectPlayer'>;
	settings: ChatTtsSettingsPort;
	getPlayer: (guildId: string) => CustomPlayer | null | undefined;
}

export class ChatTtsService implements Stoppable {
	public readonly name = '채팅 TTS 병합 타이머';
	private stopped = false;
	private readonly guildStates = new Map<string, GuildTtsState>();
	private readonly joining = new Map<string, Promise<CustomPlayer | null>>();
	/** 원인별 1회만 warn — 반복되는 동일 원인은 debug로 낮춘다 (명세 4.6) */
	private readonly warned = new BoundedMap<string, true>(1_000);

	public constructor(private readonly deps: ChatTtsDeps) {}

	/**
	 * 음악 없이 TTS만 쓰는 길드용 자동 조인 — 플레이어가 없을 때만 음성 채널에 입장해요.
	 * 같은 길드에서 동시에 들어온 메시지는 진행 중인 조인 하나를 공유해요. 실패하면 null(조용히 스킵).
	 */
	public ensureVoiceSession(guildId: string, voiceChannelId: string, textChannelId: string): Promise<CustomPlayer | null> {
		const pending = this.joining.get(guildId);
		if (pending) return pending;
		const join = (async () => {
			const hadPlayer = Boolean(this.deps.getPlayer(guildId));
			try {
				const player = (await this.deps.playback.getOrCreatePlayer(guildId, voiceChannelId, textChannelId)) as CustomPlayer;
				await this.deps.playback.connectPlayer(player);
				return player;
			} catch (error) {
				this.warnOnce(guildId, 'auto_join_failed', `[chatTts] 자동 조인 실패 (guild ${guildId}): ${error}`);
				if (!hadPlayer) await this.discardUnusedPlayer(guildId);
				return null;
			} finally {
				this.joining.delete(guildId);
			}
		})();
		this.joining.set(guildId, join);
		return join;
	}

	/** A player left behind by a failed join looks like a live session and would block every later auto-join. */
	private async discardUnusedPlayer(guildId: string): Promise<void> {
		const player = this.deps.getPlayer(guildId);
		if (!player || player.connected || player.queue.current || player.queue.tracks.length > 0) return;
		await player
			.destroy('TtsAutoJoinFailed')
			.catch((error: unknown) => this.deps.logger.warn(`[chatTts] 플레이어 정리 실패 (guild ${guildId}): ${error}`));
	}

	/**
	 * 채팅 메시지를 받아 스로틀/병합을 거쳐 합성 → dispatch까지 보낸다.
	 * text는 호출자가 preprocessTtsMessage로 전처리한 결과다 (빈 문자열이면 진입하지 않는다).
	 * 실패는 전부 조용히 스킵하고 로그만 남긴다 (명세 4.6).
	 */
	public async handleMessage(message: Message<true>, text: string, preset?: TtsUserPreset): Promise<void> {
		if (this.stopped) return;
		const guildId = message.guildId;
		const channelId = message.channelId;
		const userId = message.author.id;
		const state = this.getGuildState(guildId);
		const now = Date.now();
		const batchKey = `${channelId}:${userId}`;

		if (!this.consumeUserChars(state, userId, Math.min(text.length, TTS_CLIP_MAX_CHARS), now)) {
			this.warnOnce(
				guildId,
				`user_bucket:${userId}`,
				`[chatTts] 사용자 분당 글자 한도(${TTS_USER_CHARS_PER_MIN}자) 초과 — 메시지를 버렸어요 (guild ${guildId})`
			);
			return;
		}

		const batch = state.batches.get(batchKey);
		if (batch) {
			if (now - batch.startedAt < TTS_MERGE_WINDOW_MS) {
				batch.parts.push(text);
				return;
			}
			// 창을 넘겨 도착한 메시지 — flush 타이머와 경합하는 늦은 입력이라 버린다
			this.warnOnce(guildId, 'merge_window_drop', `[chatTts] 병합 창을 넘긴 메시지를 버렸어요 (guild ${guildId})`);
			return;
		}

		const last = state.lastSynthAt.get(userId) ?? 0;
		if (now - last < TTS_USER_INTERVAL_MS) {
			// 간격 안의 메시지는 새 병합 창을 열어 모았다가 한 발화로 합성한다 — 프리셋은 발화 시작 시점의 값을 쓴다
			const timer = setTimeout(() => {
				void this.flushBatch(guildId, batchKey);
			}, TTS_MERGE_WINDOW_MS);
			state.batches.set(batchKey, { parts: [text], startedAt: now, userId, timer, preset, messageId: message.id });
			return;
		}

		// 첫 메시지는 지연 없이 바로 합성한다
		state.lastSynthAt.set(userId, now);
		this.enqueueSynthesis(guildId, chatUtterance(text.slice(0, TTS_CLIP_MAX_CHARS), userId, message.id, preset));
	}

	/** 사용자당 분당 글자 예산을 차감한다 — 초과하면 false(메시지를 읽지 않는다) */
	private consumeUserChars(state: GuildTtsState, userId: string, chars: number, now: number): boolean {
		// These maps are keyed by user and outlive individual windows; prune stale entries so they stay bounded.
		if (state.userWindows.size > 1_000) {
			for (const [id, entry] of state.userWindows) if (now - entry.start >= 60_000) state.userWindows.delete(id);
		}
		if (state.lastSynthAt.size > 5_000) {
			for (const [id, at] of state.lastSynthAt) if (now - at >= 60_000) state.lastSynthAt.delete(id);
		}
		let window = state.userWindows.get(userId);
		if (!window || now - window.start >= 60_000) {
			window = { start: now, chars: 0 };
			state.userWindows.set(userId, window);
		}
		if (window.chars + chars > TTS_USER_CHARS_PER_MIN) return false;
		window.chars += chars;
		return true;
	}

	/** 병합 창 종료 — 모인 메시지를 한 발화로 합성한다. */
	private async flushBatch(guildId: string, batchKey: string): Promise<void> {
		const state = this.guildStates.get(guildId);
		const batch = state?.batches.get(batchKey);
		if (!state || !batch) return;
		state.batches.delete(batchKey);
		clearTimeout(batch.timer);
		state.lastSynthAt.set(batch.userId, Date.now());
		this.enqueueSynthesis(
			guildId,
			chatUtterance(batch.parts.join(' ').slice(0, TTS_CLIP_MAX_CHARS), batch.userId, batch.messageId, batch.preset)
		);
	}

	private consumeGuildChars(state: GuildTtsState, guildId: string, chars: number): boolean {
		const now = Date.now();
		if (now - state.charWindow.start >= 60_000) {
			state.charWindow.start = now;
			state.charWindow.chars = 0;
		}
		state.charWindow.chars += chars;
		if (state.charWindow.chars <= TTS_GUILD_CHARS_PER_MIN) return true;
		this.warnOnce(
			guildId,
			'char_bucket',
			`[chatTts] 길드 분당 글자 한도(${TTS_GUILD_CHARS_PER_MIN}자) 초과 — 클립을 버렸어요 (guild ${guildId})`
		);
		return false;
	}

	/** 합성 작업을 길드당 동시 2개 제한 아래로 넣고, dispatch는 메시지 순서대로 이어 붙인다. */
	private enqueueSynthesis(guildId: string, utterance: TtsUtterance): void {
		const state = this.getGuildState(guildId);
		if (!this.consumeGuildChars(state, guildId, utterance.text.length)) return;

		const synth = this.withSynthSlot(state, async () => this.prepareStream(guildId, utterance));
		// dispatch는 seq 순서로 이어 붙인다 — 합성은 병렬로 끝나도 재생 순서는 메시지 순서를 지킨다
		state.dispatchChain = state.dispatchChain
			.then(async () => {
				if (this.stopped) return;
				let stream: TtsStream;
				try {
					stream = await synth;
				} catch (error) {
					const code = error instanceof TtsError ? error.code : 'error';
					this.warnOnce(
						guildId,
						`synth:${code}`,
						`[chatTts] 합성 실패(${code}) — 클립을 버렸어요 (guild ${guildId}): ${redactError(error)}`
					);
					return;
				}
				if (this.stopped) return;
				await this.dispatchClip(guildId, { utterance, stream });
			})
			.catch((error) => {
				this.deps.logger.error(`[chatTts] dispatch failed (guild ${guildId}): ${error}`);
			});
	}

	private async withSynthSlot<T>(state: GuildTtsState, task: () => Promise<T>): Promise<T> {
		if (state.synthActive >= TTS_GUILD_CONCURRENT_SYNTH) {
			await new Promise<void>((resolve) => state.synthWaiters.push(resolve));
		}
		state.synthActive++;
		try {
			return await task();
		} finally {
			state.synthActive--;
			const next = state.synthWaiters.shift();
			if (next) next();
		}
	}

	/** 모드를 dispatch 시점에 재판정한다 (명세 4.2) — 메인 트랙 유무로 오버레이/단독을 가른다. */
	private async dispatchClip(guildId: string, clip: SoloClip): Promise<void> {
		const player = this.deps.getPlayer(guildId);
		if (!player) return; // 플레이어가 사라졌으면 클립은 조용히 소멸한다
		if (hasMusic(player)) {
			await this.dispatchOverlay(player, clip);
			return;
		}
		await this.dispatchIdle(player, clip);
	}

	/** 발음 사전을 적용해 라우터 스트림을 준비해요. 언어 폴백은 원인별로 한 번만 warn해요. */
	private async prepareStream(guildId: string, utterance: TtsUtterance, prefetch = false): Promise<TtsStream> {
		const spoken = await this.deps.pronunciation.apply(guildId, utterance.text);
		const stream = await this.deps.tts.prepare(spoken, {
			voiceId: utterance.voiceId,
			guildId,
			userId: utterance.userId,
			idempotencyKey: prefetch ? undefined : utterance.idempotencyKey,
			prefetch
		});
		if (stream.fallbackFrom) {
			this.warnOnce(
				guildId,
				`tts_fallback:${stream.fallbackFrom}`,
				`[chatTts] 언어 폴백: ${stream.fallbackFrom} → ${stream.voiceId} (guild ${guildId})`
			);
		}
		return stream;
	}

	/** 대기열에서 오래 기다린 클립은 토큰이 곧 만료되니 다시 준비해요. 실패하면 null(조용히 폐기). */
	private async freshClip(guildId: string, clip: SoloClip): Promise<SoloClip | null> {
		if (clip.stream.expiresAt - Date.now() > TTS_STREAM_REFRESH_MARGIN_MS) return clip;
		try {
			return { utterance: clip.utterance, stream: await this.prepareStream(guildId, clip.utterance, true) };
		} catch (error) {
			const code = error instanceof TtsError ? error.code : 'error';
			this.warnOnce(guildId, `refresh:${code}`, `[chatTts] 만료된 클립 재준비 실패(${code}) (guild ${guildId}): ${redactError(error)}`);
			return null;
		}
	}

	/**
	 * 커맨드가 직접 호출하는 발화 — `/tts 말하기`가 써요.
	 *
	 * 채팅 낭독과 달리 **opt-in/채널 정책을 보지 않아요**(명시적으로 명령한 발화예요).
	 * 음악이 재생 중이면 오버레이로 겹쳐 읽고, 없으면 플레이어 큐에 단독 재생해요
	 * (dispatchClip의 판단을 그대로 재사용). 반환값은 예약/단독 재생 결과예요.
	 */
	public async speakNow(
		player: CustomPlayer,
		text: string,
		preset: TtsUserPreset,
		options: { userId: string; voiceOverride?: string; idempotencyKey?: string }
	): Promise<{ mode: 'overlay' | 'solo'; voiceId: string }> {
		const utterance: TtsUtterance = {
			text,
			userId: options.userId,
			voiceId: resolveTtsVoiceId({ override: options.voiceOverride, user: preset.voice }),
			idempotencyKey: options.idempotencyKey,
			channel: preset.channel
		};
		// Synthesis is the expensive step, so every limit is checked before it.
		const state = this.getGuildState(player.guildId);
		if (!this.consumeUserChars(state, options.userId, text.length, Date.now()) || !this.consumeGuildChars(state, player.guildId, text.length)) {
			throw new TtsError('rate_limited', '1분 동안 읽을 수 있는 글자 수를 넘었어요. 잠시 후 다시 시도해 주세요.');
		}
		await this.assertOverlayRoom(player);
		const clip: SoloClip = {
			utterance,
			stream: await this.withSynthSlot(state, () => this.prepareStream(player.guildId, utterance))
		};
		if (hasMusic(player)) {
			await this.dispatchOverlay(player, clip, true);
			return { mode: 'overlay', voiceId: clip.stream.voiceId };
		}
		await this.dispatchIdle(player, clip, true);
		return { mode: 'solo', voiceId: clip.stream.voiceId };
	}

	private async assertOverlayRoom(player: CustomPlayer): Promise<void> {
		const mixerState = await this.deps.mixer.getState(player).catch(() => null);
		if ((mixerState?.announcementsQueued ?? 0) >= TTS_OVERLAY_QUEUE_MAX) {
			throw new TtsError('queue_full', '음성 안내가 밀려 있어요. 잠시 후 다시 말하기를 실행해 주세요.');
		}
	}

	/** 오버레이: mixer announce로 음악 위에 겹쳐 읽는다 (큐잉·순차는 mixer가 담당). */
	private async dispatchOverlay(player: CustomPlayer, clip: SoloClip, reportFailure = false): Promise<void> {
		const state = await this.deps.mixer.getState(player).catch(() => null);
		if ((state?.announcementsQueued ?? 0) >= TTS_OVERLAY_QUEUE_MAX) {
			this.warnOnce(player.guildId, 'overlay_overflow', `[chatTts] 안내 대기열 초과 (guild ${player.guildId})`);
			if (reportFailure) throw new TtsError('queue_full', '음성 안내가 밀려 있어요. 잠시 후 다시 말하기를 실행해 주세요.');
			return;
		}
		await this.speakOverlay(player, clip.stream.streamUrl, clip.utterance.channel, reportFailure);
	}

	/**
	 * 안내 방식 적용 — 길드 설정 3택을 mixer 호출로 옮겨요.
	 * - sequential: 순서대로 큐잉
	 * - parallel: 겹쳐서 재생
	 * - interrupt: 대기분을 먼저 비워 "가장 최근 안내만" 남겨요 (재생 중인 안내는 그대로 끝나요)
	 */
	private async speakOverlay(player: CustomPlayer, url: string, channel: TtsChannel, reportFailure = false): Promise<void> {
		try {
			const [duckLevel, mode] = await Promise.all([
				this.deps.settings.getTtsDuck(player.guildId),
				this.deps.settings.getTtsAnnounceMode(player.guildId)
			]);
			if (mode === 'interrupt') {
				await this.deps.mixer.clearAnnounceQueue(player);
			}
			await this.deps.mixer.announce(player, url, duckLevel, mode === 'parallel' ? 'parallel' : 'sequential', channel);
		} catch (error) {
			this.deps.logger.warn(`[chatTts] 오버레이 예약 실패 (guild ${player.guildId}): ${redactError(error)}`);
			if (reportFailure) throw new TtsError('playback_failed', '음성을 재생하지 못했어요. 잠시 후 다시 시도해 주세요.');
		}
	}

	/**
	 * 메인이 빈 상태 — mixer 0.5+는 무음 캐리어로 공지를 흘려 스테레오 위치까지 지킨다.
	 * 이미 단독 클립이 이어지는 중이면 기존 단독 경로로 이어 붙인다.
	 */
	private async dispatchIdle(player: CustomPlayer, clip: SoloClip, reportFailure = false): Promise<void> {
		const state = this.getGuildState(player.guildId);
		const soloActive = isTtsClip(player.queue.current) || state.soloQueue.length > 0;
		if (!soloActive) {
			await this.dispatchOverlay(player, clip, reportFailure);
			return;
		}
		await this.dispatchSolo(player, clip, reportFailure);
	}

	/** 단독: 클립을 메인 플레이어 트랙으로 재생한다. 이미 클립이 이어지는 중이면 내부 큐에 쌓는다. */
	private async dispatchSolo(player: CustomPlayer, clip: SoloClip, reportFailure = false): Promise<void> {
		const state = this.getGuildState(player.guildId);
		const soloActive = isTtsClip(player.queue.current) || state.soloQueue.length > 0;
		if (soloActive) {
			if (reportFailure && state.soloQueue.length >= TTS_SOLO_QUEUE_MAX)
				throw new TtsError('queue_full', '음성 안내가 밀려 있어요. 잠시 후 다시 시도해 주세요.');
			state.soloQueue.push(clip);
			while (state.soloQueue.length > TTS_SOLO_QUEUE_MAX) {
				state.soloQueue.shift();
				this.warnOnce(
					player.guildId,
					'solo_overflow',
					`[chatTts] 단독 대기 상한(${TTS_SOLO_QUEUE_MAX}) 초과 — 오래된 클립을 버렸어요 (guild ${player.guildId})`
				);
			}
			return;
		}
		const track = await this.resolveTtsClip(player, clip);
		if (!track) {
			if (reportFailure) throw new TtsError('playback_failed', '음성을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.');
			return;
		}
		try {
			await player.queue.add(track);
			await this.deps.playback.ensurePlayback(player);
		} catch (error) {
			this.deps.logger.warn(`[chatTts] 단독 재생 시작 실패 (guild ${player.guildId}): ${redactError(error)}`);
			if (reportFailure) throw new TtsError('playback_failed', '음성을 재생하지 못했어요. 잠시 후 다시 시도해 주세요.');
		}
	}

	/**
	 * 내부 단독 큐에서 다음 클립을 꺼내 플레이어 큐에 올린다 (재생 시작은 호출부가 결정).
	 * resolve에 실패한 클립은 버리고 다음 클립을 시도한다. 시드할 클립이 없으면 false.
	 */
	public async seedNextSoloClip(player: CustomPlayer): Promise<boolean> {
		const state = this.guildStates.get(player.guildId);
		if (!state) return false;
		while (state.soloQueue.length > 0) {
			const clip = await this.freshClip(player.guildId, state.soloQueue.shift()!);
			if (!clip) continue;
			const track = await this.resolveTtsClip(player, clip);
			if (!track) continue;
			try {
				await player.queue.add(track);
			} catch (error) {
				this.warnOnce(player.guildId, 'seed_failed', `[chatTts] 클립 큐 추가 실패 (guild ${player.guildId}): ${redactError(error)}`);
				continue;
			}
			return true;
		}
		return false;
	}

	/** 음악이 시작되면 남은 단독 큐를 오버레이로 순서대로 넘긴다 (명세 4.3 drain). */
	public async drainSoloQueueToAnnounce(player: CustomPlayer): Promise<void> {
		const state = this.guildStates.get(player.guildId);
		if (!state || state.soloQueue.length === 0) return;
		const clips = state.soloQueue.splice(0, state.soloQueue.length);
		for (const queued of clips) {
			const clip = await this.freshClip(player.guildId, queued);
			if (clip) await this.speakOverlay(player, clip.stream.streamUrl, clip.utterance.channel);
		}
	}

	public clearSoloQueue(guildId: string): void {
		const state = this.guildStates.get(guildId);
		if (state) state.soloQueue.length = 0;
	}

	/**
	 * 반복 모드가 남긴 TTS 잔재를 걷어낸다 (명세 4.2 반복 제외):
	 * 큐·이전곡의 TTS 클립을 제거하고, current가 '방금 끝난' 클립이면 다음 트랙으로 승격한다.
	 * 이미 새 클립이 current에 올라간 상태(중복 이벤트)면 current는 건드리지 않는다.
	 */
	public scrubTtsClips(player: CustomPlayer, ended: Track | UnresolvedTrack | null): void {
		const tracks = player.queue.tracks;
		if (Array.isArray(tracks)) {
			for (let i = tracks.length - 1; i >= 0; i--) {
				if (isTtsClip(tracks[i])) tracks.splice(i, 1);
			}
		}
		if (isTtsClip(player.queue.current) && this.isSameClip(player.queue.current, ended)) {
			const next = player.queue.tracks.shift();
			player.queue.current = (next ?? null) as typeof player.queue.current;
		}
		const previous = player.queue.previous;
		if (Array.isArray(previous)) {
			for (let i = previous.length - 1; i >= 0; i--) {
				if (isTtsClip(previous[i])) previous.splice(i, 1);
			}
		}
	}

	/**
	 * 이번 종료 이벤트가 TTS 클립 것인지 — 이벤트 트랙의 requester는 서버가 재구성해
	 * 지워질 수 있으므로 시작 확정값(confirmedNowPlaying)으로 한 번 더 확인한다.
	 */
	public isTtsEnded(player: CustomPlayer, track: Track | UnresolvedTrack | null): boolean {
		return isTtsClip(track) || isTtsClip(player.transitionState?.confirmedNowPlaying ?? null);
	}

	/**
	 * TTS가 켜진 길드에서는 큐가 비어도 라이브러리의 idle destroy(10s)를 취소하고 음성에 남는다
	 * (명세 4.2: 음악이 끝나면 다음 채팅부터 단독 낭독 + idle 규칙은 5분 빈 방 타이머).
	 * `internal_queueempty` 키는 lavalink-client의 내부 계약이라 라이브러리 업그레이드에 취약하다.
	 */
	public async keepAliveForTts(player: CustomPlayer): Promise<void> {
		try {
			if (!this.deps.tts.isEnabled()) return;
			const settings = await this.deps.settings.getTtsSettings(player.guildId);
			if (!isChannelToggleActiveAnywhere(settings)) return;
			const handle = player.getData<ReturnType<typeof setTimeout> | null | undefined>('internal_queueempty');
			if (handle !== undefined && handle !== null) clearTimeout(handle);
			player.setData('internal_queueempty', undefined);
			this.deps.logger.debug(`[chatTts] idle destroy를 취소하고 음성에 남았어요 (guild ${player.guildId})`);
		} catch (error) {
			this.deps.logger.debug(`[chatTts] keep-alive failed (guild ${player.guildId}): ${error}`);
		}
	}

	/**
	 * 종료: 대기 중인 병합 창 타이머를 모두 해제하고 길드 상태를 버려요. 읽다 만 채팅은 영속 대상이 아니에요.
	 * 이후 메시지는 받지 않아서 새 타이머가 생기지 않아요.
	 */
	public async stop(): Promise<void> {
		this.stopped = true;
		for (const state of this.guildStates.values()) {
			for (const batch of state.batches.values()) clearTimeout(batch.timer);
		}
		this.guildStates.clear();
	}

	/** 플레이어 소멸 시 대기 병합·단독 큐를 버린다. 합성 중인 작업은 끝나면 플레이어 부재로 조용히 소멸한다. */
	public clearGuild(guildId: string): void {
		const state = this.guildStates.get(guildId);
		if (!state) return;
		for (const batch of state.batches.values()) clearTimeout(batch.timer);
		this.guildStates.delete(guildId);
	}

	/** 클립 공개 URL을 Lavalink 트랙으로 resolve하고 제목을 붙인다. 실패 시 null (조용히 폐기). */
	private async resolveTtsClip(player: CustomPlayer, clip: SoloClip): Promise<Track | null> {
		try {
			const result = await player.search({ query: clip.stream.streamUrl }, { id: TTS_CLIP_REQUESTER_ID, username: '채팅 TTS' });
			const track = result?.tracks?.[0] as Track | undefined;
			if (!track) {
				this.warnOnce(player.guildId, 'resolve_empty', `[chatTts] 클립 resolve 결과가 비었어요 (guild ${player.guildId})`);
				return null;
			}
			track.info.title = `TTS: ${clip.utterance.text.slice(0, 20)}`;
			return track;
		} catch (error) {
			this.warnOnce(player.guildId, 'resolve_failed', `[chatTts] 클립 resolve 실패 (guild ${player.guildId}): ${redactError(error)}`);
			return null;
		}
	}

	private isSameClip(
		a: Track | UnresolvedTrack | { encoded?: unknown } | null,
		b: Track | UnresolvedTrack | { encoded?: unknown } | null
	): boolean {
		const encodedA = (a as { encoded?: unknown } | null)?.encoded;
		const encodedB = (b as { encoded?: unknown } | null)?.encoded;
		if (typeof encodedA === 'string' && typeof encodedB === 'string') return encodedA === encodedB;
		return a === b;
	}

	private getGuildState(guildId: string): GuildTtsState {
		let state = this.guildStates.get(guildId);
		if (!state) {
			state = {
				batches: new Map(),
				lastSynthAt: new Map(),
				charWindow: { start: Date.now(), chars: 0 },
				userWindows: new Map(),
				synthActive: 0,
				synthWaiters: [],
				dispatchChain: Promise.resolve(),
				soloQueue: []
			};
			this.guildStates.set(guildId, state);
		}
		return state;
	}

	private warnOnce(guildId: string, cause: string, message: string): void {
		const key = `${guildId}:${cause}`;
		if (this.warned.has(key)) {
			this.deps.logger.debug(message);
			return;
		}
		this.warned.set(key, true);
		this.deps.logger.warn(message);
	}
}

function hasMusic(player: CustomPlayer): boolean {
	return (!!player.queue.current && !isTtsClip(player.queue.current)) || player.queue.tracks.some((track) => !isTtsClip(track));
}

function chatUtterance(text: string, userId: string, messageId: string, preset?: TtsUserPreset): TtsUtterance {
	return {
		text,
		userId,
		voiceId: resolveTtsVoiceId({ user: preset?.voice }),
		idempotencyKey: `msg-${messageId}`,
		channel: preset?.channel ?? 'both'
	};
}

/** Lavalink and mixer errors can echo the clip identifier, which is a bearer URL. */
function redactError(error: unknown): string {
	return redactTtsStreamUrls(String(error));
}
