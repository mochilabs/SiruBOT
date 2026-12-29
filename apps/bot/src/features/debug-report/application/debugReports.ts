import { createErrorCode } from '@sirubot/utils/errorCode';
import { DAY_MS, kstDayKey, nextKstTime } from '@sirubot/utils/kst';
import type { DebugReport } from './debugReport.ts';

export const DEBUG_CODE_DAYS = 7;
export const DEBUG_COOLDOWN_SECONDS = 60;
export const DEBUG_DAILY_LIMIT = 10;

const CODE_TTL_SECONDS = DEBUG_CODE_DAYS * 24 * 60 * 60;
const DAY_KEY_TTL_SECONDS = 25 * 60 * 60;

const KEY = 'sirubot:debug-report';
const reportKey = (code: string) => `${KEY}:code:${code}`;
const cooldownKey = (userId: string, guildId: string | null) => `${KEY}:cooldown:${userId}:${guildId ?? 'dm'}`;
const usageKey = (userId: string, day: string) => `${KEY}:used:${userId}:${day}`;

export interface DebugReportStore {
	isReady(): boolean;
	get(key: string): Promise<string | null>;
	set(key: string, value: string, ttlSeconds: number): Promise<void>;
	delete(key: string): Promise<void>;
	claim(key: string, value: string, ttlSeconds: number): Promise<boolean>;
	increment(key: string, ttlSeconds: number): Promise<number>;
	decrement(key: string, ttlSeconds: number): Promise<void>;
}

export type DebugIssue =
	| { kind: 'issued'; code: string; expiresAt: number }
	| { kind: 'cooldown'; code: string; retryAt: number }
	| { kind: 'making' }
	| { kind: 'daily'; retryAt: number }
	| { kind: 'unavailable' };

export type DebugLookup = { kind: 'found'; code: string; report: DebugReport } | { kind: 'invalid' | 'missing' | 'unavailable' };

const CODE_PREFIX = 'DBG';
const CODE = '[2-9A-HJKMNP-Z]{8}';
const PREFIXED_CODE = new RegExp(`${CODE_PREFIX}[-\\s]*(${CODE})(?![0-9A-Z])`);
const BARE_CODE = new RegExp(`^(${CODE})$`);

/** 오류 코드와 헷갈리지 않게 앞에 DBG를 붙여요. */
export const formatDebugCode = (code: string): string => `${CODE_PREFIX}-${code}`;

/** 문장째 붙여 넣어도 코드만 찾아요. */
export function parseDebugCode(input: string): string | null {
	const text = input.trim().toUpperCase();
	return (PREFIXED_CODE.exec(text) ?? BARE_CODE.exec(text))?.[1] ?? null;
}

function parseJson<T>(raw: string | null): T | null {
	if (!raw) return null;
	try {
		return JSON.parse(raw) as T;
	} catch {
		return null;
	}
}

export interface DebugReports {
	/** `collect`는 도배 제한을 통과한 뒤에만 불러요. */
	issue(from: { userId: string; guildId: string | null }, collect: () => Promise<DebugReport>): Promise<DebugIssue>;
	open(input: string): Promise<DebugLookup>;
	/** 코드에는 사용자 ID가 없어서, 하루 횟수만 지우면 돼요. */
	forgetUser(userId: string): Promise<void>;
}

export function createDebugReports({ store }: { store: DebugReportStore }): DebugReports {
	return {
		async issue({ userId, guildId }, collect) {
			const now = new Date();
			const code = createErrorCode();
			const cooldown = cooldownKey(userId, guildId);
			const usage = usageKey(userId, kstDayKey(now));
			const claimed = { code, retryAt: now.getTime() + DEBUG_COOLDOWN_SECONDS * 1000 };
			if (!(await store.claim(cooldown, JSON.stringify(claimed), DEBUG_COOLDOWN_SECONDS))) {
				const last = parseJson<typeof claimed>(await store.get(cooldown));
				if (!last) return { kind: 'unavailable' };
				// 아직 모으는 중이면 저장에 실패할 수도 있어서 코드를 미리 보여주지 않아요.
				return (await store.get(reportKey(last.code))) === null ? { kind: 'making' } : { kind: 'cooldown', ...last };
			}

			let saved = false;
			let counted = false;
			try {
				if ((await store.increment(usage, DAY_KEY_TTL_SECONDS)) > DEBUG_DAILY_LIMIT) {
					return { kind: 'daily', retryAt: nextKstTime(now, 0).getTime() };
				}
				counted = true;
				await store.set(reportKey(code), JSON.stringify(await collect()), CODE_TTL_SECONDS);
				// Redis가 끊기면 set이 조용히 지나가서, 열리지 않는 코드를 주지 않게 다시 읽어 봐요.
				saved = (await store.get(reportKey(code))) !== null;
				return saved ? { kind: 'issued', code, expiresAt: now.getTime() + CODE_TTL_SECONDS * 1000 } : { kind: 'unavailable' };
			} finally {
				if (!saved) await store.delete(cooldown);
				if (counted && !saved) await store.decrement(usage, DAY_KEY_TTL_SECONDS);
			}
		},

		async open(input) {
			const code = parseDebugCode(input);
			if (!code) return { kind: 'invalid' };
			if (!store.isReady()) return { kind: 'unavailable' };
			const report = parseJson<DebugReport>(await store.get(reportKey(code)));
			return report ? { kind: 'found', code, report } : { kind: 'missing' };
		},

		async forgetUser(userId) {
			const days = [Date.now(), Date.now() - DAY_MS].map((at) => kstDayKey(new Date(at)));
			await Promise.all(days.map((day) => store.delete(usageKey(userId, day))));
		}
	};
}
