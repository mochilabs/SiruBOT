import { REPEAT_MODES } from '@sirubot/utils/guildSettingsContract';
import { assertSafeMusicQuery, type CustomPlayer } from '../../../music/index.ts';
import type { AiToolDeps } from './deps.ts';
import { musicActor, withAppError } from './musicControlBridge.ts';
import { PLATFORM_MAP, requireGuild, trackInfo } from './musicHelpers.ts';
import { inlineValue } from './summary.ts';
import type { AiTool } from './types.ts';

export type MusicPlaybackToolDeps = Pick<AiToolDeps, 'settings' | 'musicPort' | 'getMusic' | 'getQueueControl' | 'getMusicPlay' | 'getAudio'>;

const MAX_QUERY_CHARS = 1_500;

// A string test on purpose: any http(s) URL anywhere in the query counts, whatever source prefix precedes it.
function isLinkQuery(query: unknown): boolean {
	return /https?:\/\//i.test(String(query ?? ''));
}

/** The confirmation has to show everything that will be sent, so a link is never shortened. */
function describePlay(query: unknown): string {
	const text = String(query ?? '').trim();
	if (!isLinkQuery(text)) return `곡 재생: ${inlineValue(text)}`;
	if (text.length > MAX_QUERY_CHARS) return '주소가 너무 길어서 재생할 수 없는 링크예요.';
	return `곡 재생\n\`${text.replaceAll('`', '%60').replace(/\s+/g, ' ')}\``;
}

export function createMusicPlaybackTools(deps: MusicPlaybackToolDeps): AiTool[] {
	const port = deps.musicPort;
	const musicPlayTool: AiTool = {
		name: 'music_play',
		effect: 'music',
		highImpact: (args) => isLinkQuery(args.query),
		summarize: (args) => describePlay(args.query),
		description:
			'음성 채널에서 음악을 재생해요. 봇이 있는 음성 채널에 곡을 넣고, 사용자는 그 채널에 있어야 해요 (관리자, 서버 관리, DJ 역할은 밖에서도 가능). 제목, 아티스트, URL을 검색어로 넘기세요. 플레이리스트 결과는 앞 100곡까지 대기열에 넣어요. source: youtube(기본)|spotify|soundcloud.',
		properties: {
			query: {
				type: 'string',
				description: '곡 제목, 아티스트, 또는 URL'
			},
			source: {
				type: 'string',
				description: '검색 소스 (기본 youtube)',
				enum: ['youtube', 'spotify', 'soundcloud']
			}
		},
		required: ['query'],
		statusIcon: 'music_note',
		status: '음악을 찾고 있어요…',
		execute: async (args, ctx) => {
			const actor = musicActor(ctx, port);
			const query = String(args.query ?? '').trim();
			if (!query) throw new Error('검색어가 필요해요.');
			if (query.length > MAX_QUERY_CHARS) throw new Error('검색어나 주소가 너무 길어요.');
			const sourceKey = String(args.source ?? 'youtube');
			const platform = PLATFORM_MAP[sourceKey] ?? 'ytsearch';

			const result = await withAppError(() => {
				assertSafeMusicQuery(query);
				return deps
					.getMusicPlay()
					.play(
						actor,
						{ query, platform, requester: { id: ctx.userId, username: ctx.username }, textChannelId: ctx.channelId },
						{ kind: 'all', limit: 100 }
					);
			});

			// wasIdle만으로는 판별할 수 없다 — 추천곡 크로스페이드 중 유저 요청이면 enqueueTrack이
			// wasIdle:false를 돌려주면서도 곡을 맨 앞으로 잘라 즉시 재생(PLAY_NOW)하므로, 확정된
			// nowPlaying과 신청 곡을 직접 비교해 "지금 재생"인지 판별한다.
			const played = result.queued[0]!;
			const nowPlaying = port.nowPlayingTrack(result.player as CustomPlayer);
			const isPlayingNow = nowPlaying !== null && port.isSameTrack(nowPlaying, played);
			const queueSize = result.player.queue.tracks.length;
			return JSON.stringify({
				status: 'ok',
				action: isPlayingNow ? 'playing' : 'queued',
				track: trackInfo(played),
				queue_size: queueSize,
				queue_position: isPlayingNow ? null : Math.max(1, queueSize - result.queued.length + 1)
			});
		}
	};

	const musicPauseTool: AiTool = {
		name: 'music_pause',
		effect: 'music',
		highImpact: false,
		summarize: () => '재생/일시정지 전환',
		description: '현재 재생을 일시정지해요. 이미 일시정지 상태라면 재생을 이어 해요 (토글).',
		properties: {},
		required: [],
		statusIcon: 'play',
		status: '재생을 바꾸고 있어요…',
		execute: async (_args, ctx) => {
			const actor = musicActor(ctx, port);
			if (deps.getAudio()!.getPlayer(actor.guildId)?.paused) {
				await withAppError(() => deps.getMusic().resume(actor));
				return JSON.stringify({ status: 'resumed' });
			}
			await withAppError(() => deps.getMusic().pause(actor));
			return JSON.stringify({ status: 'paused' });
		}
	};

	const musicSkipTool: AiTool = {
		name: 'music_skip',
		effect: 'music',
		highImpact: false,
		summarize: () => '다음 곡으로 넘기기',
		description: '현재 재생 중인 곡을 건너뛰고 다음 곡을 재생해요. 대기열이 비어 있으면 현재 곡을 끝내요.',
		properties: {},
		required: [],
		statusIcon: 'arrow_forward',
		status: '다음 곡으로 넘기고 있어요…',
		execute: async (_args, ctx) => {
			const actor = musicActor(ctx, port);
			await withAppError(() => deps.getMusic().skipNow(actor));
			const player = deps.getAudio()!.getPlayer(actor.guildId);
			const next = player ? port.nowPlayingTrack(player) : null;
			return JSON.stringify({ status: 'ok', now_playing: next ? trackInfo(next) : null });
		}
	};

	const musicStopTool: AiTool = {
		name: 'music_stop',
		effect: 'music',
		highImpact: true,
		needsConfirm: () => true,
		summarize: () => '대기열을 비우고 재생을 멈춘 뒤 음성 채널에서 내보내기',
		description: '대기열을 비우고 재생을 중지한 뒤 음성 채널에서 봇이 나가요. 완전히 끄고 싶을 때만 쓰세요.',
		properties: {},
		required: [],
		statusIcon: 'stop',
		status: '멈추고 나가고 있어요…',
		execute: async (_args, ctx) => {
			await withAppError(() => deps.getMusic().stop(musicActor(ctx, port)));
			return JSON.stringify({ status: 'stopped' });
		}
	};

	const musicQueueTool: AiTool = {
		name: 'music_queue',
		effect: 'read',
		description: '현재 재생 중인 곡과 대기열(최대 15곡)을 확인해요. 사용자가 "무슨 노래 틀어줘 / 다음에 뭐야"라고 물으면 쓰세요.',
		properties: {},
		required: [],
		statusIcon: 'queue',
		status: '대기열을 보고 있어요…',
		execute: async (_args, ctx) => {
			const guildId = requireGuild(ctx);
			const player = deps.getAudio()!.getPlayer(guildId);
			if (!player) throw new Error('현재 재생 중인 곡이 없어요.');
			const current = port.nowPlayingTrack(player);
			const upcoming = player.queue.tracks.slice(0, 15);
			return JSON.stringify({
				playing: current ? trackInfo(current) : null,
				paused: player.paused,
				queue_size: player.queue.tracks.length,
				upcoming: upcoming.map((track, index) => ({ position: index + 1, ...trackInfo(track) }))
			});
		}
	};

	const musicVolumeTool: AiTool = {
		name: 'music_volume',
		effect: 'music',
		highImpact: false,
		summarize: (args) => (args.volume === undefined || args.volume === null ? '볼륨 확인' : `볼륨을 ${inlineValue(args.volume)}(으)로 조절`),
		description: '볼륨을 조회하거나 조절해요. volume을 주면 0~150으로 설정하고, 안 주면 현재 볼륨을 알려줘요.',
		properties: {
			volume: {
				type: 'integer',
				description: '설정할 볼륨 (0~150). 생략하면 현재 볼륨 조회'
			}
		},
		required: [],
		statusIcon: 'volume_up',
		status: (args) => (args.volume === undefined || args.volume === null ? '볼륨을 보고 있어요…' : '볼륨을 바꾸고 있어요…'),
		execute: async (args, ctx) => {
			const guildId = requireGuild(ctx);
			if (args.volume === undefined || args.volume === null) {
				const saved = await deps.settings.getVolume(guildId);
				return JSON.stringify({ status: 'ok', volume: saved });
			}
			const { volume: updated, playing } = await withAppError(() =>
				deps.getMusic().setVolume(musicActor(ctx, port), Math.round(Number(args.volume)))
			);
			return JSON.stringify({ status: 'ok', volume: updated, is_playing: playing });
		}
	};

	const musicSeekTool: AiTool = {
		name: 'music_seek',
		effect: 'music',
		highImpact: false,
		summarize: (args) => `현재 곡을 ${inlineValue(args.time)} 위치로 이동`,
		description: '현재 곡의 특정 시간으로 이동해요. time은 "90"(초), "1:30", "1:02:03" 형식이에요.',
		properties: {
			time: { type: 'string', description: '이동할 시간 (예: 90, 1:30)' }
		},
		required: ['time'],
		statusIcon: 'clock',
		status: '시간을 옮기고 있어요…',
		execute: async (args, ctx) => {
			// 파싱 실패는 NaN으로 넘겨요 — 인가·스트림·형식·범위 검증은 공용 유스케이스가 맡아요.
			const ms = port.parseTimeToMs(String(args.time ?? '')) ?? Number.NaN;
			const { positionMs, track } = await withAppError(() => deps.getMusic().seek(musicActor(ctx, port), ms));
			return JSON.stringify({ status: 'ok', seeked_to_ms: positionMs, track: trackInfo(track) });
		}
	};

	const musicShuffleTool: AiTool = {
		name: 'music_shuffle',
		effect: 'music',
		highImpact: true,
		summarize: () => '대기열 섞기',
		description: '대기열의 곡 순서를 랜덤으로 섞어요.',
		properties: {},
		required: [],
		statusIcon: 'shuffle',
		status: '대기열을 섞고 있어요…',
		execute: async (_args, ctx) => {
			const { count } = await withAppError(() => deps.getQueueControl().shuffle(musicActor(ctx, port), { source: 'ai-shuffle' }));
			return JSON.stringify({ status: 'ok', queue_size: count });
		}
	};

	const musicRepeatTool: AiTool = {
		name: 'music_repeat',
		effect: 'music',
		highImpact: false,
		summarize: (args) => (args.mode === undefined || args.mode === null ? '반복 모드 확인' : `반복 모드를 ${inlineValue(args.mode)}(으)로 변경`),
		description: '반복 모드를 설정하거나 조회해요. mode를 주면 설정하고, 안 주면 현재 모드를 알려줘요.',
		properties: {
			mode: { type: 'string', description: '반복 모드', enum: [...REPEAT_MODES] }
		},
		required: [],
		statusIcon: 'repeat',
		status: (args) => (args.mode === undefined || args.mode === null ? '반복 설정을 보고 있어요…' : '반복을 바꾸고 있어요…'),
		execute: async (args, ctx) => {
			const guildId = requireGuild(ctx);
			const mode = args.mode === undefined || args.mode === null ? null : String(args.mode);
			if (mode === null) {
				const current = await deps.settings.getRepeat(guildId);
				return JSON.stringify({ status: 'ok', mode: current });
			}
			const { mode: updated } = await withAppError(() => deps.getMusic().setRepeat(musicActor(ctx, port), mode));
			return JSON.stringify({ status: 'ok', mode: updated });
		}
	};

	const musicPreviousTool: AiTool = {
		name: 'music_previous',
		effect: 'music',
		highImpact: false,
		summarize: () => '이전 곡으로 돌아가기',
		description: '이전에 재생한 곡을 다시 재생해요.',
		properties: {},
		required: [],
		statusIcon: 'arrow_back',
		status: '이전 곡으로 돌아가고 있어요…',
		execute: async (_args, ctx) => {
			const { track } = await withAppError(() => deps.getMusic().previous(musicActor(ctx, port)));
			return JSON.stringify({ status: 'ok', playing: trackInfo(track) });
		}
	};

	return [
		musicPlayTool,
		musicPauseTool,
		musicSkipTool,
		musicStopTool,
		musicQueueTool,
		musicVolumeTool,
		musicSeekTool,
		musicShuffleTool,
		musicRepeatTool,
		musicPreviousTool
	];
}
