import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mockLogger = vi.hoisted(() => ({ error: vi.fn() }));
vi.mock('../utils/logger.ts', () => ({ getLogger: () => mockLogger }));

import { validateEnv } from './env.ts';

const BASE_ENV: Record<string, string | undefined> = {
	STORAGE_PUBLIC_URL: 'https://cdn.example.com',
	STORAGE_AUTH_KEY: undefined,
	AUTH_KEY: undefined
};

describe('validateEnv fail-closed', () => {
	beforeEach(() => {
		mockLogger.error.mockReset();
		vi.spyOn(process, 'exit').mockImplementation(((code?: number) => {
			throw new Error(`process.exit(${code})`);
		}) as never);
		for (const [key, value] of Object.entries(BASE_ENV)) {
			if (value === undefined) delete process.env[key];
			else process.env[key] = value;
		}
	});

	afterEach(() => {
		vi.restoreAllMocks();
		for (const key of Object.keys(BASE_ENV)) delete process.env[key];
	});

	it('키가 둘 다 없으면 process.exit(1)로 기동을 거부해요', () => {
		expect(() => validateEnv()).toThrow('process.exit(1)');
		expect(mockLogger.error).toHaveBeenCalledWith('STORAGE_AUTH_KEY 또는 AUTH_KEY 중 하나는 반드시 설정해야 해요.');
	});

	it('STORAGE_AUTH_KEY만 있으면 그 키로 기동해요', () => {
		process.env.STORAGE_AUTH_KEY = 'storage-key';
		expect(validateEnv()).toMatchObject({ storageAuthKey: 'storage-key' });
	});

	it('AUTH_KEY만 있으면 폴백 키로 기동해요', () => {
		process.env.AUTH_KEY = 'shared-key';
		expect(validateEnv()).toMatchObject({ storageAuthKey: 'shared-key' });
	});

	it('둘 다 있으면 STORAGE_AUTH_KEY를 우선해요', () => {
		process.env.STORAGE_AUTH_KEY = 'storage-key';
		process.env.AUTH_KEY = 'shared-key';
		expect(validateEnv()).toMatchObject({ storageAuthKey: 'storage-key' });
	});
});
