import type { PrismaClient } from '@sirubot/prisma';
import { decryptSecret, decryptsWith, deriveKeyFromSecret, encryptSecret } from '@sirubot/utils/secretBox';
import type { Env } from '../config/env.ts';

const PREFIX = 'enc:v1:';

export type SecretStorageEnv = Pick<Env, 'NODE_ENV' | 'DATA_ENCRYPTION_KEY' | 'DATA_ENCRYPTION_KEY_PREVIOUS' | 'AUTH_KEY' | 'NOTIFIER_AUTH_KEY'>;

export class SecretStorage {
	private readonly primary: Buffer | null;
	private readonly candidates: (Buffer | null)[];

	public constructor(env: SecretStorageEnv) {
		const dedicated = env.DATA_ENCRYPTION_KEY?.trim();
		const previous = env.DATA_ENCRYPTION_KEY_PREVIOUS?.trim();
		const dedicatedSecrets = [dedicated, previous].filter((value): value is string => Boolean(value));
		// 예전 배포는 AUTH_KEY로 봉인했으므로 복호 후보로만 남겨요.
		const legacySecrets = [env.AUTH_KEY?.trim(), env.NOTIFIER_AUTH_KEY?.trim()].filter((value): value is string => Boolean(value));

		this.primary = dedicated ? deriveKeyFromSecret(dedicated) : env.NODE_ENV === 'production' ? null : deriveKeyFromSecret(legacySecrets[0]);
		this.candidates = [...dedicatedSecrets, ...legacySecrets].map(deriveKeyFromSecret);
	}

	public sealWebhookToken(token: string): string {
		if (!this.primary) return token;
		return `${PREFIX}${encryptSecret(token, this.primary)}`;
	}

	public openWebhookToken(stored: string): string {
		if (!stored.startsWith(PREFIX)) return stored;
		return decryptSecret(stored.slice(PREFIX.length), this.candidates) ?? '';
	}

	/** 평문이거나 주 키가 아닌 키로 봉인된 값이면 다시 봉인해야 해요. */
	public needsReseal(stored: string): boolean {
		if (!this.primary) return false;
		if (!stored.startsWith(PREFIX)) return true;
		return !decryptsWith(stored.slice(PREFIX.length), this.primary);
	}

	/** 기동 시 한 번: 평문·옛 키로 저장된 웹훅 토큰을 주 키로 다시 봉인해요. 복호 못 하는 행은 건드리지 않아요. */
	public async resealWebhookTokens(db: Pick<PrismaClient, 'socialSubscription'>): Promise<{ resealed: number; unreadable: number }> {
		if (!this.primary) return { resealed: 0, unreadable: 0 };
		const rows = await db.socialSubscription.findMany({ select: { id: true, webhookToken: true } });
		let resealed = 0;
		let unreadable = 0;
		for (const row of rows) {
			if (!this.needsReseal(row.webhookToken)) continue;
			const plain = this.openWebhookToken(row.webhookToken);
			if (!plain) {
				unreadable++;
				continue;
			}
			await db.socialSubscription.updateMany({
				where: { id: row.id, webhookToken: row.webhookToken },
				data: { webhookToken: this.sealWebhookToken(plain) }
			});
			resealed++;
		}
		return { resealed, unreadable };
	}
}
