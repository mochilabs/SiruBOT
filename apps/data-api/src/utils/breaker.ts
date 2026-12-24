import { getLogger } from './logger.ts';

const logger = getLogger('breaker');

type State = 'closed' | 'open' | 'half-open';

interface BreakerState {
	state: State;
	failures: number;
	openedAt: number;
	/** Overrides the default cooldown while open, e.g. a provider's Retry-After. */
	cooldownMs?: number;
	/** When the current half-open probe was handed out; a hung probe expires so the breaker can retry. */
	probeAt?: number;
}

export class CircuitBreaker {
	private readonly states = new Map<string, BreakerState>();

	public constructor(
		private readonly failureThreshold = 5,
		private readonly cooldownMs = 60_000
	) {}

	public canAttempt(name: string): boolean {
		const s = this.states.get(name);
		if (!s || s.state === 'closed') return true;
		if (s.state === 'open') {
			if (Date.now() - s.openedAt >= (s.cooldownMs ?? this.cooldownMs)) {
				s.state = 'half-open';
				s.probeAt = Date.now();
				return true;
			}
			return false;
		}
		// Half-open: one probe at a time, but an unanswered probe expires after a cooldown.
		if (s.probeAt !== undefined && Date.now() - s.probeAt < this.cooldownMs) return false;
		s.probeAt = Date.now();
		return true;
	}

	public recordSuccess(name: string): void {
		this.states.delete(name);
	}

	public recordFailure(name: string): void {
		const s = this.states.get(name) ?? {
			state: 'closed' as State,
			failures: 0,
			openedAt: 0
		};
		s.failures++;
		if (s.state === 'half-open' || s.failures >= this.failureThreshold) {
			if (s.state !== 'open') logger.warn(`circuit open: ${name} (${s.failures} failures)`);
			s.state = 'open';
			s.openedAt = Date.now();
			s.cooldownMs = undefined;
			s.probeAt = undefined;
		}
		this.states.set(name, s);
	}

	/** Opens at once, without waiting for the failure threshold. */
	public trip(name: string, cooldownMs: number): void {
		logger.warn(`circuit open: ${name} (blocked for ${Math.round(cooldownMs / 1000)}s)`);
		this.states.set(name, { state: 'open', failures: this.failureThreshold, openedAt: Date.now(), cooldownMs });
	}

	/** Gives back a half-open probe that was cancelled before it could answer. */
	public releaseProbe(name: string): void {
		const s = this.states.get(name);
		if (s?.state === 'half-open') s.probeAt = undefined;
	}

	public snapshot(): Record<string, { state: State; failures: number }> {
		return Object.fromEntries([...this.states.entries()].map(([k, v]) => [k, { state: v.state, failures: v.failures }]));
	}
}

export const breaker = new CircuitBreaker();
