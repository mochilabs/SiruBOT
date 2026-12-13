import { BUILTIN_EQ_PRESETS, FILTER_TOGGLE_NAMES, isFilterToggle } from '@sirubot/utils/audioFilters';
import { isLyricsNotFound, searchLyrics } from '../../../../services/dataApiClient.ts';
import type { AiToolDeps } from './deps.ts';
import { musicActor, withAppError } from './musicControlBridge.ts';
import { PLATFORM_MAP, requireDjOrAlone, requireGuild, requireVoice, trackInfo } from './musicHelpers.ts';
import { inlineValue } from './summary.ts';
import type { AiTool } from './types.ts';

export type MusicExtrasToolDeps = Pick<
	AiToolDeps,
	'db' | 'audioService' | 'mixerService' | 'playlistService' | 'musicPort' | 'getFilters' | 'getAudio'
>;

export function createMusicExtrasTools(deps: MusicExtrasToolDeps): AiTool[] {
	const port = deps.musicPort;
	function requirePlayer(guildId: string) {
		const player = deps.getAudio()!.getPlayer(guildId);
		if (!player) throw new Error('현재 재생 중인 곡이 없어요.');
		return player;
	}

	const musicRemoveTool: AiTool = {
		name: 'music_remove',
		effect: 'music',
		summarize: (args) => `대기열 ${inlineValue(args.position)}번 곡 삭제`,
		description: '대기열에서 특정 위치의 곡을 삭제해요. position은 music_queue에서 확인한 1-based 번호예요.',
		properties: {
			position: { type: 'integer', description: '삭제할 곡의 대기열 번호 (1부터)' }
		},
		required: ['position'],
		status: '시루가 대기열에서 곡을 삭제하는 중..',
		execute: async (args, ctx) => {
			await requireDjOrAlone(ctx, port);
			const guildId = requireGuild(ctx);
			const player = requirePlayer(guildId);
			const position = Math.round(Number(args.position));
			const queueLength = port.getUserQueuedTracks(player).length;
			if (!Number.isFinite(position) || position < 1 || position > queueLength)
				throw new Error(`대기열 범위를 벗어났어요. 현재 대기열: ${queueLength}곡`);
			const removed = await player.queue.splice(position - 1, 1);
			const removedTracks = Array.isArray(removed) ? removed : [removed];
			if (removedTracks.length === 0) throw new Error('곡을 삭제할 수 없었어요.');
			void deps.mixerService.preloadUpcoming(player).catch(() => null);
			return JSON.stringify({ status: 'ok', removed: trackInfo(removedTracks[0]!) });
		}
	};

	const musicMoveTool: AiTool = {
		name: 'music_move',
		effect: 'music',
		summarize: (args) => `대기열 ${inlineValue(args.from)}번 곡을 ${inlineValue(args.to)}번으로 이동`,
		description: '대기열의 곡을 다른 위치로 옮겨요.',
		properties: {
			from: { type: 'integer', description: '현재 위치 (1부터)' },
			to: { type: 'integer', description: '옮길 목표 위치 (1부터)' }
		},
		required: ['from', 'to'],
		status: '시루가 대기열 순서를 바꾸는 중..',
		execute: async (args, ctx) => {
			await requireDjOrAlone(ctx, port);
			const guildId = requireGuild(ctx);
			const player = requirePlayer(guildId);
			const from = Math.round(Number(args.from));
			const to = Math.round(Number(args.to));
			const queueLength = port.getUserQueuedTracks(player).length;
			// Math.round(Number('abc')) is NaN, and every NaN comparison is false, so check it explicitly.
			if (!Number.isInteger(from) || !Number.isInteger(to) || from < 1 || from > queueLength || to < 1 || to > queueLength)
				throw new Error(`대기열 범위를 벗어났어요. 현재 대기열: ${queueLength}곡`);
			if (from === to) throw new Error('같은 위치로는 이동할 수 없어요.');
			const [track] = await player.queue.splice(from - 1, 1);
			if (!track) throw new Error('곡을 이동할 수 없었어요.');
			await player.queue.splice(to - 1, 0, track);
			void deps.mixerService.preloadUpcoming(player).catch(() => null);
			return JSON.stringify({ status: 'ok', moved: trackInfo(track), from, to });
		}
	};

	const musicFilterTool: AiTool = {
		name: 'music_filter',
		effect: 'music',
		summarize: (args) => `음질 필터 적용: ${inlineValue(args.preset ?? args.eq_preset ?? args.user_eq_preset)}`,
		description:
			'오디오 필터를 바꿔요. preset은 효과를 켜거나 꺼요(같은 걸 또 보내면 꺼짐, reset이면 효과와 이퀄라이저 모두 초기화). eq_preset은 이퀄라이저 프리셋을 적용해요(저음 강조는 bass). user_eq_preset은 사용자가 저장한 EQ 프리셋을 이름으로 적용해요. 셋 중 하나는 꼭 보내요.',
		properties: {
			preset: {
				type: 'string',
				description: '켜거나 끌 효과',
				enum: [...FILTER_TOGGLE_NAMES, 'reset']
			},
			eq_preset: {
				type: 'string',
				description: '적용할 내장 이퀄라이저 프리셋',
				enum: BUILTIN_EQ_PRESETS.map((eqPreset) => eqPreset.id)
			},
			user_eq_preset: {
				type: 'string',
				description: '적용할 내 EQ 프리셋 이름(사용자가 대시보드에 저장한 것)'
			}
		},
		required: [],
		status: '시루가 음질 필터를 적용하는 중..',
		execute: async (args, ctx) => {
			const actor = musicActor(ctx, port);
			const filters = deps.getFilters();
			const preset = args.preset === undefined ? null : String(args.preset);
			const eqPreset = args.eq_preset === undefined ? null : String(args.eq_preset);
			const userPresetName = args.user_eq_preset === undefined ? null : String(args.user_eq_preset).trim();
			if (!preset && !eqPreset && !userPresetName) throw new Error('필터나 EQ 프리셋을 지정해 주세요.');

			if (preset === 'reset') {
				await withAppError(() => filters.reset(actor));
				return JSON.stringify({ status: 'ok', active_filters: [], eq_preset: null });
			}
			let enabled: boolean | undefined;
			if (preset) {
				if (!isFilterToggle(preset)) throw new Error('알 수 없는 필터 프리셋이에요.');
				enabled = (await withAppError(() => filters.toggle(actor, preset))).enabled;
			}
			if (eqPreset) await withAppError(() => filters.applyBuiltinEqPreset(actor, eqPreset));
			if (userPresetName) {
				const userPresets = await filters.listUserEqPresets(actor.userId);
				const match = userPresets.find((userPreset) => userPreset.name === userPresetName || userPreset.id === userPresetName);
				if (!match) {
					const names = userPresets.map((userPreset) => userPreset.name);
					throw new Error(
						names.length ? `내 EQ 프리셋에 없는 이름이에요. 저장된 프리셋: ${names.join(', ')}` : '저장된 내 EQ 프리셋이 없어요.'
					);
				}
				await withAppError(() => filters.applyUserEqPreset(actor, match.id));
			}
			const state = filters.getState(actor.guildId);
			return JSON.stringify({
				status: 'ok',
				...(preset ? { preset, enabled } : {}),
				active_filters: state?.toggles ?? [],
				eq_preset: state?.eqPreset?.id ?? null
			});
		}
	};

	const musicLyricsTool: AiTool = {
		name: 'music_lyrics',
		effect: 'read',
		description: '곡 가사를 찾아줘요. query를 안 주면 현재 재생 중인 곡의 가사를 찾아요.',
		properties: {
			query: { type: 'string', description: '가사 검색어 (곡 제목/아티스트). 생략 시 현재 재생 곡' }
		},
		required: [],
		status: '시루가 가사를 찾는 중..',
		execute: async (args, ctx) => {
			let query = String(args.query ?? '').trim();
			if (!query) {
				const player = deps.getAudio()!.getPlayer(requireGuild(ctx));
				const current = player?.queue.current;
				if (!current) throw new Error('검색어를 입력하거나 곡을 재생 중이어야 해요.');
				query = `${current.info.author} ${current.info.title}`.replace(/\(.*?\)|\[.*?\]/g, '').trim();
			}
			const results = await searchLyrics(query).catch((error: unknown) => {
				if (isLyricsNotFound(error)) return [];
				throw new Error('가사를 검색하는 중 오류가 발생했어요.');
			});
			if (!results.length || (!results[0]!.plainLyrics && !results[0]!.syncedLyrics))
				throw new Error(`**${query}**에 대한 가사를 찾을 수 없었어요.`);
			const result = results[0]!;
			let lyrics = (result.plainLyrics ?? result.syncedLyrics ?? '').replace(/\[\d{2}:\d{2}\.\d{2,3}\]\s*/g, '');
			if (lyrics.length > 1500) lyrics = `${lyrics.slice(0, 1500)}\n\n*... (가사가 길어 잘렸어요)*`;
			return JSON.stringify({ status: 'ok', track: result.trackName, artist: result.artistName, lyrics });
		}
	};

	const musicHistoryTool: AiTool = {
		name: 'music_history',
		effect: 'read',
		description: '이 서버의 최근 재생 기록을 보여줘요.',
		properties: {
			limit: { type: 'integer', description: '가져올 개수 (1~15, 기본 10)' }
		},
		required: [],
		status: '시루가 재생 기록을 확인하는 중..',
		execute: async (args, ctx) => {
			const guildId = requireGuild(ctx);
			const rawLimit = args.limit === undefined || args.limit === null ? 10 : Math.round(Number(args.limit));
			const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(rawLimit, 1), 15) : 10;
			const history = await deps.db.guildTrackHistory.findMany({
				where: { guildId },
				orderBy: { createdAt: 'desc' },
				take: limit,
				include: { track: true }
			});
			if (history.length === 0) return JSON.stringify({ status: 'ok', items: [] });
			return JSON.stringify({
				status: 'ok',
				items: history
					.filter((h) => h.track)
					.map((h) => ({
						played_at: h.createdAt.toISOString(),
						title: h.track.title,
						artist: h.track.artist,
						url: h.track.url,
						requested_by: h.userId
					}))
			});
		}
	};

	const musicPlaylistTool: AiTool = {
		name: 'music_playlist',
		effect: 'music',
		summarize: (args) => `플레이리스트 재생: ${inlineValue(args.name)}`,
		description: '내 보관함의 플레이리스트를 재생해요. 이름으로 찾고, 최대 100곡까지 대기열에 넣어요.',
		properties: {
			name: { type: 'string', description: '플레이리스트 이름' }
		},
		required: ['name'],
		status: '시루가 플레이리스트를 재생하는 중..',
		execute: async (args, ctx) => {
			const { guildId, voiceChannelId } = requireVoice(ctx);
			if (!ctx.member || !(await port.checkCanAddTracks(guildId, ctx.member))) {
				throw new Error('봇과 같은 음성 채널에 있거나 DJ·관리자 권한이 있어야 곡을 추가할 수 있어요.');
			}
			const name = String(args.name ?? '').trim();
			if (!name) throw new Error('플레이리스트 이름이 필요해요.');

			const { playlist, tracks } = await deps.playlistService.getPlaylistTracks(ctx.userId, name);
			if (tracks.length === 0) throw new Error(`**${playlist.name}** 플레이리스트가 비어있어요.`);

			const player = await deps.audioService.getOrCreatePlayer(guildId, voiceChannelId, ctx.channelId);
			await deps.audioService.connectPlayer(player);

			let added = 0;
			const batchTracks = tracks.slice(0, 100);
			const CONCURRENCY = 5;
			for (let i = 0; i < batchTracks.length; i += CONCURRENCY) {
				const batch = batchTracks.slice(i, i + CONCURRENCY);
				const results = await Promise.allSettled(
					batch.map((t) =>
						deps.audioService.search(player, t.track.url, PLATFORM_MAP[String(t.track.source)] ?? 'ytsearch', {
							id: ctx.userId,
							username: ctx.username
						})
					)
				);
				for (const result of results) {
					if (result.status === 'fulfilled' && result.value.tracks.length > 0) {
						await deps.audioService.enqueueTrack(player, result.value.tracks[0]);
						added++;
					}
				}
			}
			if (added === 0) throw new Error('플레이리스트 곡을 대기열에 추가하지 못했어요.');
			await deps.audioService.ensurePlayback(player);
			return JSON.stringify({ status: 'ok', playlist: playlist.name, added });
		}
	};

	return [musicRemoveTool, musicMoveTool, musicFilterTool, musicLyricsTool, musicHistoryTool, musicPlaylistTool];
}
