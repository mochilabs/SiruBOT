import { afterEach, describe, expect, it, vi } from 'vitest';
import { validateEnv } from './env.ts';

describe('shard timing env', () => {
	afterEach(() => {
		vi.unstubAllEnvs();
	});

	const load = (env: Record<string, string>) => {
		vi.stubEnv('DISCORD_TOKEN', 'token');
		for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);
		return validateEnv();
	};

	it('has defaults that satisfy the ordering', () => {
		expect(load({})).toMatchObject({ SHARD_SELF_STOP_MS: 60_000, SHARD_HANDOVER_MS: 90_000 });
	});

	it('refuses a handover time that does not outlast self-stop, shutdown cap and margin', () => {
		expect(() => load({ SHARD_HANDOVER_MS: '80000' })).toThrow('SHARD_HANDOVER_MS');
		expect(() => load({ SHARD_SELF_STOP_MS: '70000' })).toThrow('SHARD_HANDOVER_MS');
		expect(() => load({ SHARD_HANDOVER_MS: '120000', SHARD_SELF_STOP_MS: '90000' })).not.toThrow();
	});
});
