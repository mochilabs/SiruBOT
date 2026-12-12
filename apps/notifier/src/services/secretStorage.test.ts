import { afterEach, describe, expect, it, vi } from 'vitest';
import { encryptSecret, deriveKeyFromSecret } from '@sirubot/utils/secretBox';
import { needsReseal, openWebhookToken, resealWebhookTokens, sealWebhookToken } from './secretStorage.ts';

const AUTH = 'test-auth-key-for-notifier';
const DATA = 'dedicated-data-encryption-key';
const OLD_DATA = 'previous-data-encryption-key';

function sealedWith(secret: string, token: string): string {
	return `enc:v1:${encryptSecret(token, deriveKeyFromSecret(secret))}`;
}

function clearKeys() {
	vi.stubEnv('AUTH_KEY', '');
	vi.stubEnv('NOTIFIER_AUTH_KEY', '');
	vi.stubEnv('DATA_ENCRYPTION_KEY', '');
	vi.stubEnv('DATA_ENCRYPTION_KEY_PREVIOUS', '');
}

afterEach(() => {
	vi.unstubAllEnvs();
});

describe('sealWebhookToken / openWebhookToken', () => {
	it('DATA_ENCRYPTION_KEY로 봉인하고 AUTH_KEY로는 봉인하지 않아요', () => {
		clearKeys();
		vi.stubEnv('AUTH_KEY', AUTH);
		vi.stubEnv('DATA_ENCRYPTION_KEY', DATA);

		const sealed = sealWebhookToken('super-secret-token');
		expect(sealed.startsWith('enc:v1:')).toBe(true);
		expect(sealed).not.toContain('super-secret-token');
		expect(openWebhookToken(sealed)).toBe('super-secret-token');

		vi.stubEnv('DATA_ENCRYPTION_KEY', '');
		vi.stubEnv('NODE_ENV', 'production');
		expect(openWebhookToken(sealed)).toBe('');
	});

	it('AUTH_KEY로 봉인된 옛 행도 복호해요', () => {
		clearKeys();
		vi.stubEnv('AUTH_KEY', AUTH);
		vi.stubEnv('DATA_ENCRYPTION_KEY', DATA);
		expect(openWebhookToken(sealedWith(AUTH, 'legacy-token'))).toBe('legacy-token');
	});

	it('DATA_ENCRYPTION_KEY_PREVIOUS로 봉인된 행도 복호해요', () => {
		clearKeys();
		vi.stubEnv('DATA_ENCRYPTION_KEY', DATA);
		vi.stubEnv('DATA_ENCRYPTION_KEY_PREVIOUS', OLD_DATA);
		expect(openWebhookToken(sealedWith(OLD_DATA, 'old-token'))).toBe('old-token');
	});

	it('평문 옛 데이터도 그대로 읽혀요', () => {
		clearKeys();
		vi.stubEnv('DATA_ENCRYPTION_KEY', DATA);
		expect(openWebhookToken('legacy-plain-token')).toBe('legacy-plain-token');
	});

	it('개발 환경에서 전용 키가 없으면 AUTH_KEY로 봉인해요', () => {
		clearKeys();
		vi.stubEnv('NODE_ENV', 'development');
		vi.stubEnv('AUTH_KEY', AUTH);
		const sealed = sealWebhookToken('dev-token');
		expect(sealed.startsWith('enc:v1:')).toBe(true);
		expect(openWebhookToken(sealed)).toBe('dev-token');
	});
});

describe('needsReseal / resealWebhookTokens', () => {
	it('평문과 옛 키 봉인은 재봉인 대상이고 주 키 봉인은 아니에요', () => {
		clearKeys();
		vi.stubEnv('AUTH_KEY', AUTH);
		vi.stubEnv('DATA_ENCRYPTION_KEY', DATA);
		expect(needsReseal('plain')).toBe(true);
		expect(needsReseal(sealedWith(AUTH, 't'))).toBe(true);
		expect(needsReseal(sealedWith(DATA, 't'))).toBe(false);
	});

	it('평문·옛 키 행만 주 키로 다시 봉인하고 복호 못 하는 행은 남겨요', async () => {
		clearKeys();
		vi.stubEnv('AUTH_KEY', AUTH);
		vi.stubEnv('DATA_ENCRYPTION_KEY', DATA);
		const rows = [
			{ id: 'plain', webhookToken: 'plain-token' },
			{ id: 'legacy', webhookToken: sealedWith(AUTH, 'legacy-token') },
			{ id: 'current', webhookToken: sealedWith(DATA, 'current-token') },
			{ id: 'lost', webhookToken: sealedWith('unknown-key', 'lost-token') }
		];
		const updateMany = vi.fn(async (_args: { where: { id: string }; data: { webhookToken: string } }) => ({ count: 1 }));
		const db = { socialSubscription: { findMany: vi.fn(async () => rows), updateMany } };

		const result = await resealWebhookTokens(db as never);

		expect(result).toEqual({ resealed: 2, unreadable: 1 });
		const updated = new Map(updateMany.mock.calls.map(([args]) => [args.where.id, args.data.webhookToken]));
		expect([...updated.keys()].sort()).toEqual(['legacy', 'plain']);
		expect(openWebhookToken(updated.get('plain')!)).toBe('plain-token');
		expect(needsReseal(updated.get('legacy')!)).toBe(false);
	});
});
