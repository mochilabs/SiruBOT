import { createHash, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest, preHandlerAsyncHookHandler } from 'fastify';
import { getAppLogger } from './logger.ts';

/** 길이가 다른 문자열도 timingSafeEqual로 비교하려고 sha256으로 길이를 맞춰요. */
export function timingSafeKeyEqual(a: string, b: string): boolean {
	const da = createHash('sha256').update(a, 'utf8').digest();
	const db = createHash('sha256').update(b, 'utf8').digest();
	return timingSafeEqual(da, db);
}

const MIN_PRODUCTION_KEY_LENGTH = 32;
const PLACEHOLDER_KEYS = new Set(['youshallnotpass', 'changeme', 'secret', 'password', 'key']);

/** 프로덕션에서 예시 값이나 짧은 키로 기동하지 않게 막아요. 서비스 간 키 하나로 전체 데이터에 접근할 수 있어서예요. */
export function assertStrongKey(key: string, appName: string, env: NodeJS.ProcessEnv = process.env): void {
	if (env.NODE_ENV !== 'production') return;
	const trimmed = key.trim();
	if (PLACEHOLDER_KEYS.has(trimmed.toLowerCase()) || trimmed.length < MIN_PRODUCTION_KEY_LENGTH) {
		throw new Error(
			`${appName} auth key가 너무 약해요 — 프로덕션에서는 예시 값이 아닌 ${MIN_PRODUCTION_KEY_LENGTH}자 이상의 무작위 키가 필요해요.`
		);
	}
}

function rejectUnauthorized(header: string | undefined, key: string, reply: FastifyReply): FastifyReply | null {
	if (typeof header !== 'string') return reply.code(401).send({ error: '인증 정보가 없어요.' });
	if (!timingSafeKeyEqual(header, key)) return reply.code(401).send({ error: '인증에 실패했어요.' });
	return null;
}

export interface KeyAuthHookOptions {
	key: string | undefined;
	appName: string;
	/** 정확히 일치하는 경로만 면제해요. 접두사 매칭은 /api/health/* 아래에 생길 라우트를 무인증으로 열어요. */
	excludePaths: string[];
}

/** `register()`로 감싸면 루트 라우트에 훅이 안 붙으니, 반환된 함수를 직접 await 호출해야 해요. */
export function createKeyAuthHook(options: KeyAuthHookOptions): (fastify: FastifyInstance) => Promise<void> {
	const { key, appName, excludePaths } = options;
	return async function keyAuth(fastify: FastifyInstance): Promise<void> {
		const logger = getAppLogger(appName)('auth');
		if (!key) {
			logger.error('AUTH_KEY is not set - refusing to start (fail-closed)');
			throw new Error('AUTH_KEY is not set - refusing to start (fail-closed)');
		}
		assertStrongKey(key, appName);
		logger.info('AUTH_KEY is set, auth will be enabled');
		fastify.addHook('onRequest', async (request, reply) => {
			const path = request.url.split('?')[0];
			if (excludePaths.includes(path)) return;
			const denied = rejectUnauthorized(request.headers.authorization, key, reply);
			if (denied) return denied;
		});
	};
}

export interface KeyPreHandlerOptions {
	key: string;
	appName: string;
}

export function createKeyPreHandler(options: KeyPreHandlerOptions): preHandlerAsyncHookHandler {
	const { key, appName } = options;
	if (!key) throw new Error(`${appName} auth key가 비어 있어요 — ${appName.toUpperCase()}_AUTH_KEY 또는 AUTH_KEY를 설정해야 해요.`);
	assertStrongKey(key, appName);

	return async function authPreHandler(request: FastifyRequest, reply: FastifyReply) {
		const denied = rejectUnauthorized(request.headers.authorization, key, reply);
		return denied ?? undefined;
	};
}
