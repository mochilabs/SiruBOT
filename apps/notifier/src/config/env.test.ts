import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mockLogger = vi.hoisted(() => ({ error: vi.fn() }));
vi.mock('../utils/logger.ts', () => ({ getLogger: () => mockLogger }));

import { validateEnv } from './env.ts';

const KEY_NAMES = ['NOTIFIER_AUTH_KEY', 'AUTH_KEY', 'TWITCH_EVENTSUB_SECRET', 'SHUTDOWN_TIMEOUT_MS'] as const;
const STRONG_DATA_KEY = 'a'.repeat(32);

describe('validateEnv fail-closed', () => {
	beforeEach(() => {
		mockLogger.error.mockReset();
		vi.spyOn(process, 'exit').mockImplementation(((code?: number) => {
			throw new Error(`process.exit(${code})`);
		}) as never);
		for (const key of KEY_NAMES) delete process.env[key];
	});

	afterEach(() => {
		vi.restoreAllMocks();
		vi.unstubAllEnvs();
		for (const key of KEY_NAMES) delete process.env[key];
	});

	it('키가 둘 다 없으면 process.exit(1)로 기동을 거부해요', () => {
		expect(() => validateEnv()).toThrow('process.exit(1)');
		expect(mockLogger.error).toHaveBeenCalledWith('NOTIFIER_AUTH_KEY 또는 AUTH_KEY 중 하나는 반드시 설정해야 해요.');
	});

	it('NOTIFIER_AUTH_KEY만 있으면 그 키로 기동해요', () => {
		process.env.NOTIFIER_AUTH_KEY = 'notifier-key';
		expect(validateEnv()).toMatchObject({ notifierAuthKey: 'notifier-key' });
	});

	it('AUTH_KEY만 있으면 폴백 키로 기동해요', () => {
		process.env.AUTH_KEY = 'shared-key';
		expect(validateEnv()).toMatchObject({ notifierAuthKey: 'shared-key' });
	});

	it('둘 다 있으면 NOTIFIER_AUTH_KEY를 우선해요', () => {
		process.env.NOTIFIER_AUTH_KEY = 'notifier-key';
		process.env.AUTH_KEY = 'shared-key';
		expect(validateEnv()).toMatchObject({ notifierAuthKey: 'notifier-key' });
	});

	it('프로덕션에서 DATA_ENCRYPTION_KEY가 없으면 기동을 거부해요', () => {
		vi.stubEnv('NODE_ENV', 'production');
		vi.stubEnv('DATA_ENCRYPTION_KEY', '');
		process.env.AUTH_KEY = 'shared-key';
		expect(() => validateEnv()).toThrow('process.exit(1)');
		expect(mockLogger.error).toHaveBeenCalledWith(expect.stringContaining('DATA_ENCRYPTION_KEY'));
	});

	it('프로덕션에서 DATA_ENCRYPTION_KEY가 32자 미만이거나 AUTH_KEY와 같으면 기동을 거부해요', () => {
		vi.stubEnv('NODE_ENV', 'production');
		vi.stubEnv('DATA_ENCRYPTION_KEY', 'short-key');
		process.env.AUTH_KEY = 'shared-key';
		expect(() => validateEnv()).toThrow('process.exit(1)');

		vi.stubEnv('DATA_ENCRYPTION_KEY', STRONG_DATA_KEY);
		process.env.AUTH_KEY = STRONG_DATA_KEY;
		expect(() => validateEnv()).toThrow('process.exit(1)');

		delete process.env.AUTH_KEY;
		process.env.NOTIFIER_AUTH_KEY = STRONG_DATA_KEY;
		expect(() => validateEnv()).toThrow('process.exit(1)');
	});

	it('프로덕션에서 32자 이상의 독립 DATA_ENCRYPTION_KEY가 있으면 기동해요', () => {
		vi.stubEnv('NODE_ENV', 'production');
		vi.stubEnv('DATA_ENCRYPTION_KEY', STRONG_DATA_KEY);
		process.env.AUTH_KEY = 'shared-key';
		expect(validateEnv().notifierAuthKey).toBe('shared-key');
	});

	it('TWITCH_EVENTSUB_SECRET는 비어 있지 않을 때 20~100자여야 해요', () => {
		process.env.AUTH_KEY = 'shared-key';
		process.env.TWITCH_EVENTSUB_SECRET = '';
		expect(validateEnv().TWITCH_EVENTSUB_SECRET).toBe('');

		process.env.TWITCH_EVENTSUB_SECRET = 'too-short';
		expect(() => validateEnv()).toThrow('TWITCH_EVENTSUB_SECRET');

		process.env.TWITCH_EVENTSUB_SECRET = 'x'.repeat(101);
		expect(() => validateEnv()).toThrow('TWITCH_EVENTSUB_SECRET');

		process.env.TWITCH_EVENTSUB_SECRET = 'valid-eventsub-secret-20';
		expect(validateEnv().TWITCH_EVENTSUB_SECRET).toBe('valid-eventsub-secret-20');
	});

	it('SHUTDOWN_TIMEOUT_MS는 기본 9초이고 양의 정수만 받아요', () => {
		process.env.AUTH_KEY = 'shared-key';
		expect(validateEnv().SHUTDOWN_TIMEOUT_MS).toBe(9_000);

		process.env.SHUTDOWN_TIMEOUT_MS = '25000';
		expect(validateEnv().SHUTDOWN_TIMEOUT_MS).toBe(25_000);

		for (const invalid of ['0', '-1', '1.5', 'abc']) {
			process.env.SHUTDOWN_TIMEOUT_MS = invalid;
			expect(() => validateEnv()).toThrow('SHUTDOWN_TIMEOUT_MS');
		}
	});
});
