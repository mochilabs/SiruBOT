import { describe, expect, it, vi } from 'vitest';
import { encryptSecret, deriveKeyFromSecret } from '@sirubot/utils/secretBox';
import { SecretStorage } from './secretStorage.ts';

const AUTH = 'test-auth-key-for-notifier';
const DATA = 'dedicated-data-encryption-key-32-chars-min';
const OLD_DATA = 'previous-data-encryption-key-32-chars-min';

function sealedWith(secret: string, token: string): string {
	return `enc:v1:${encryptSecret(token, deriveKeyFromSecret(secret)!)}`;
}

describe('SecretStorage', () => {
	it('DATA_ENCRYPTION_KEY로 봉인하고 AUTH_KEY로는 봉인하지 않아요', () => {
		const storage = new SecretStorage({ AUTH_KEY: AUTH, DATA_ENCRYPTION_KEY: DATA });
		const sealed = storage.sealWebhookToken('super-secret-token');
		expect(sealed.startsWith('enc:v1:')).toBe(true);
		expect(sealed).not.toContain('super-secret-token');
		expect(storage.openWebhookToken(sealed)).toBe('super-secret-token');

		const prodWithoutDataKey = new SecretStorage({ NODE_ENV: 'production', AUTH_KEY: AUTH });
		expect(prodWithoutDataKey.openWebhookToken(sealed)).toBe('');
	});

	it('AUTH_KEY로 봉인된 옛 행도 복호해요', () => {
		const storage = new SecretStorage({ AUTH_KEY: AUTH, DATA_ENCRYPTION_KEY: DATA });
		expect(storage.openWebhookToken(sealedWith(AUTH, 'legacy-token'))).toBe('legacy-token');
	});

	it('DATA_ENCRYPTION_KEY_PREVIOUS로 봉인된 행도 복호해요', () => {
		const storage = new SecretStorage({ DATA_ENCRYPTION_KEY: DATA, DATA_ENCRYPTION_KEY_PREVIOUS: OLD_DATA });
		expect(storage.openWebhookToken(sealedWith(OLD_DATA, 'old-token'))).toBe('old-token');
	});

	it('평문 옛 데이터도 그대로 읽혀요', () => {
		const storage = new SecretStorage({ DATA_ENCRYPTION_KEY: DATA });
		expect(storage.openWebhookToken('legacy-plain-token')).toBe('legacy-plain-token');
	});

	it('개발 환경에서 전용 키가 없으면 AUTH_KEY로 봉인해요', () => {
		const storage = new SecretStorage({ NODE_ENV: 'development', AUTH_KEY: AUTH });
		const sealed = storage.sealWebhookToken('dev-token');
		expect(sealed.startsWith('enc:v1:')).toBe(true);
		expect(storage.openWebhookToken(sealed)).toBe('dev-token');
	});

	it('평문과 옛 키 봉인은 재봉인 대상이고 주 키 봉인은 아니에요', () => {
		const storage = new SecretStorage({ AUTH_KEY: AUTH, DATA_ENCRYPTION_KEY: DATA });
		expect(storage.needsReseal('plain')).toBe(true);
		expect(storage.needsReseal(sealedWith(AUTH, 't'))).toBe(true);
		expect(storage.needsReseal(sealedWith(DATA, 't'))).toBe(false);
	});

	it('평문·옛 키 행만 주 키로 다시 봉인하고 복호 못 하는 행은 남겨요', async () => {
		const storage = new SecretStorage({ AUTH_KEY: AUTH, DATA_ENCRYPTION_KEY: DATA });
		const rows = [
			{ id: 'plain', webhookToken: 'plain-token' },
			{ id: 'legacy', webhookToken: sealedWith(AUTH, 'legacy-token') },
			{ id: 'current', webhookToken: sealedWith(DATA, 'current-token') },
			{ id: 'lost', webhookToken: sealedWith('unknown-key', 'lost-token') }
		];
		const updateMany = vi.fn(async (_args: { where: { id: string }; data: { webhookToken: string } }) => ({ count: 1 }));
		const db = { socialSubscription: { findMany: vi.fn(async () => rows), updateMany } };

		const result = await storage.resealWebhookTokens(db as never);

		expect(result).toEqual({ resealed: 2, unreadable: 1 });
		const updated = new Map(updateMany.mock.calls.map(([args]) => [args.where.id, args.data.webhookToken]));
		expect([...updated.keys()].sort()).toEqual(['legacy', 'plain']);
		expect(storage.openWebhookToken(updated.get('plain')!)).toBe('plain-token');
		expect(storage.needsReseal(updated.get('legacy')!)).toBe(false);
	});
});
