import type { PrismaClient } from '@sirubot/prisma';
import { decryptSecret, decryptsWith, deriveKeyFromSecret, encryptSecret } from '@sirubot/utils/secretBox';

const PREFIX = 'enc:v1:';

function dedicatedSecrets(): string[] {
	return [process.env.DATA_ENCRYPTION_KEY?.trim(), process.env.DATA_ENCRYPTION_KEY_PREVIOUS?.trim()].filter((value): value is string =>
		Boolean(value)
	);
}

/** 예전 배포는 AUTH_KEY로 봉인했으므로 복호 후보로만 남겨요. */
function legacySecrets(): string[] {
	return [process.env.AUTH_KEY?.trim(), process.env.NOTIFIER_AUTH_KEY?.trim()].filter((value): value is string => Boolean(value));
}

function primaryStorageKey(): Buffer | null {
	const dedicated = process.env.DATA_ENCRYPTION_KEY?.trim();
	if (dedicated) return deriveKeyFromSecret(dedicated);
	// 개발 환경 편의용. 프로덕션은 config/env.ts가 DATA_ENCRYPTION_KEY 없이 기동을 막아요.
	if (process.env.NODE_ENV === 'production') return null;
	return deriveKeyFromSecret(legacySecrets()[0]);
}

function candidateKeys(): (Buffer | null)[] {
	return [...dedicatedSecrets(), ...legacySecrets()].map(deriveKeyFromSecret);
}

export function sealWebhookToken(token: string): string {
	const key = primaryStorageKey();
	if (!key) return token;
	return `${PREFIX}${encryptSecret(token, key)}`;
}

export function openWebhookToken(stored: string): string {
	if (!stored.startsWith(PREFIX)) return stored;
	return decryptSecret(stored.slice(PREFIX.length), candidateKeys()) ?? '';
}

/** 평문이거나 주 키가 아닌 키로 봉인된 값이면 다시 봉인해야 해요. */
export function needsReseal(stored: string): boolean {
	const key = primaryStorageKey();
	if (!key) return false;
	if (!stored.startsWith(PREFIX)) return true;
	return !decryptsWith(stored.slice(PREFIX.length), key);
}

/** 기동 시 한 번: 평문·옛 키로 저장된 웹훅 토큰을 주 키로 다시 봉인해요. 복호 못 하는 행은 건드리지 않아요. */
export async function resealWebhookTokens(db: Pick<PrismaClient, 'socialSubscription'>): Promise<{ resealed: number; unreadable: number }> {
	if (!primaryStorageKey()) return { resealed: 0, unreadable: 0 };
	const rows = await db.socialSubscription.findMany({ select: { id: true, webhookToken: true } });
	let resealed = 0;
	let unreadable = 0;
	for (const row of rows) {
		if (!needsReseal(row.webhookToken)) continue;
		const plain = openWebhookToken(row.webhookToken);
		if (!plain) {
			unreadable++;
			continue;
		}
		await db.socialSubscription.updateMany({
			where: { id: row.id, webhookToken: row.webhookToken },
			data: { webhookToken: sealWebhookToken(plain) }
		});
		resealed++;
	}
	return { resealed, unreadable };
}
