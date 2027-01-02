import { emptyFilterState, type PlayerFilterState } from '@sirubot/utils/audioFilters';
import { Message } from 'discord.js';
import { LavalinkManager, Player, PlayerJson, PlayerOptions, Track } from 'lavalink-client';
import type { TrackNames } from '../../application/recordingLink.ts';
import { RelatedTrackHistory } from './relatedTrackHistory.ts';
import { RequesterMemory } from './requesterMemory.ts';

type Chapter = {
	name: string;
	start: number;
	end: number;
	duration: number;
};

export type CustomPlayerJson = PlayerJson & {
	messageId: string | null;
	currentEpoch?: number;
	relatedTrackHistory?: string[];
	filterState?: PlayerFilterState;
};

export type TransitionState = {
	stopByCommand: boolean;
	lastStartedEncoded: string | null;
	preloadConsumedAt: number | null;
	/** Confirmed by trackStart; queue.current can be shifted prematurely by lavalink-client. */
	confirmedNowPlaying: Track | null;
	serverConsumedTrack: Track | null;
	lastRecordedKey?: string | null;
};
export type OverrideAction = 'PLAY_NOW' | 'STOP';

export interface PendingOverride {
	epoch: number;
	action: OverrideAction;
	intentKey: string;
	recovery: boolean;
	timer: NodeJS.Timeout;
}

export interface MixerRuntime {
	pending: Map<string, PendingOverride>;
	transitionSeq: number;
	lastTargetUid: string | null;
	invalidateTimer: NodeJS.Timeout | null;
	recoveryProbeTimer?: NodeJS.Timeout | null;
	armedStart: { encoded: string; startMs: number } | null;
}

export class CustomPlayer extends Player {
	public readonly relatedTrackHistory = new RelatedTrackHistory();
	/** Recommendations this player picked, to re-tag them when the server starts one the local queue no longer holds. */
	public readonly relatedPicks = new RelatedTrackHistory();
	public readonly requesters = new RequesterMemory();
	public resettingVoice = false;
	/** Set while a saved player is being rebuilt, so its empty state never overwrites the saved one. */
	public restoring = false;
	public messageId: string | null = null;
	public controller: Message | null = null;
	public chapters: Chapter[] = [];
	public chaptersTrackIdentifier: string | null = null;
	/** ISRC로 확인된 곡명과 가수예요. 다른 곡으로 넘어가면 identifier가 달라서 쓰지 않아요. */
	public verifiedNames: (TrackNames & { identifier: string }) | null = null;
	public filterState: PlayerFilterState = emptyFilterState();
	/** 일반 패널에도 실시간 가사를 보여줘요. 재생이 끝나면 다시 꺼져요. */
	public cardLyrics = false;
	/** 고정 패널에서 보고 있는 대기열 쪽이에요. 곡이 바뀌면 첫 쪽으로 돌아가요. */
	public panelQueuePage: { page: number; trackIdentifier: string | undefined } | null = null;
	public consecutiveErrors: number = 0;
	public transitionState: TransitionState = {
		stopByCommand: false,
		lastStartedEncoded: null,
		preloadConsumedAt: null,
		confirmedNowPlaying: null,
		serverConsumedTrack: null,
		lastRecordedKey: null
	};
	public currentEpoch: number = 1;
	public mixerRuntime: MixerRuntime = {
		pending: new Map(),
		transitionSeq: 0,
		lastTargetUid: null,
		invalidateTimer: null,
		recoveryProbeTimer: null,
		armedStart: null
	};

	constructor(options: PlayerOptions, LavalinkManager: LavalinkManager, dontEmitPlayerCreateEvent?: boolean) {
		super(options, LavalinkManager, dontEmitPlayerCreateEvent);
	}

	/** 멈춘 동안에도 Lavalink가 위치를 계속 보내서, 기준 시각이 있어도 흐르지 않게 해요. */
	public override get position(): number {
		return this.paused ? this.lastPosition : super.position;
	}

	// lavalink-client의 pause는 lastPositionChange만 비워서, 마지막 갱신 때의 위치로 되돌아가요.
	public override async pause() {
		if (!this.paused) this.lastPosition = this.position;
		return super.pause();
	}

	public override async resume() {
		if (this.paused) this.lastPositionChange = Date.now();
		return super.resume();
	}

	public override toJSON() {
		return {
			...super.toJSON(),
			messageId: this.messageId,
			currentEpoch: this.currentEpoch,
			// Player takes a snapshot before subclass fields initialize.
			relatedTrackHistory: this.relatedTrackHistory?.toJSON() ?? [],
			filterState: this.filterState
		};
	}
}

export async function destroyStoppedPlayer(player: Player): Promise<void> {
	try {
		await player.destroy('StopCommand');
	} catch {
		await player.stopPlaying().catch(() => null);
		await player.disconnect(true).catch(() => null);
	}
}
