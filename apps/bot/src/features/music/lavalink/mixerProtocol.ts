import { redactTtsStreamUrls } from '../../../lib/ttsStreamUrl.ts';
import type { OverrideAction } from './player/customPlayer.ts';

export interface MixerStateResponse {
	guildId: string;
	protocolVersion?: number;
	state?: string;
	lastKnownEpoch?: number;
	crossfadeEnabled: boolean;
	crossfadeMs: number;
	crossfadeMode?: 'simple' | 'automix';
	duckLevel: number;
	normalizationEnabled?: boolean;
	adaptiveTransitionsSupported?: boolean;
	silenceEnabled?: boolean;
	/** Missing on mixer versions without spatial audio. */
	spatialEnabled?: boolean;
	silenceThresholdDb?: number;
	tailConfirmMs?: number;
	nextTrimMs?: [number, number] | null;
	announcementsQueued?: number;
	hasNext?: boolean;
	crossfadeActive?: boolean;
}

export interface MixerAnnounceReceipt {
	guildId: string;
	id: number;
	position: number;
	queueLength: number;
}

export interface ArmRequestOptions {
	epoch: number;
	encodedTrack: string | null;
	isEmpty?: boolean;
	preserveTransition?: boolean;
	startPositionMs?: number;
	outgoingEndPositionMs?: number;
}

export interface OverrideRequestOptions {
	epoch: number;
	action: OverrideAction;
	encodedTrack?: string | null;
}

export class MixerRequestError extends Error {
	public lastKnownEpoch?: number;
	public v2WindowOpenAt?: number;

	public constructor(
		public readonly status: number,
		message: string,
		extra?: { lastKnownEpoch?: number; v2WindowOpenAt?: number }
	) {
		super(redactTtsStreamUrls(message));
		this.name = 'MixerRequestError';
		this.lastKnownEpoch = extra?.lastKnownEpoch;
		this.v2WindowOpenAt = extra?.v2WindowOpenAt;
	}
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export async function retryOnMixerConflict<T>(
	player: { currentEpoch?: number },
	run: (isRetry: boolean) => Promise<T>,
	beforeRetry?: (prevEpoch: number | undefined) => boolean
): Promise<T | undefined> {
	try {
		return await run(false);
	} catch (error: unknown) {
		if (!(error instanceof MixerRequestError) || error.status !== 409) throw error;
		const prevEpoch = player.currentEpoch;
		if (typeof error.lastKnownEpoch === 'number') {
			player.currentEpoch = Math.max(player.currentEpoch ?? 0, error.lastKnownEpoch);
		}
		if (typeof error.v2WindowOpenAt === 'number') {
			const remaining = error.v2WindowOpenAt - Date.now() + 50;
			if (remaining > 0) await sleep(remaining);
		}
		if (beforeRetry && !beforeRetry(prevEpoch)) return undefined;
		return run(true);
	}
}
