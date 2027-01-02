import { pickRpcCorrelation, type RedisEventContract, type RedisRpcContract, type RedisRpcRequest, type RedisRpcResponse } from '@sirubot/utils';
import { REDIS_MESSAGE_MAX_AGE_MS, unwrapRedisMessage, type RedisSigning } from '@sirubot/utils/redisEnvelope';
import type { Guild } from 'discord.js';
import type { z } from 'zod';
import { AppError, plainUserMessage, stripCustomEmoji } from './appError.ts';
import { inGuildTheme } from './guildThemeScope.ts';
import type { RedisLogger, RedisPublisher } from './redisPublisher.ts';

export interface RedisRuntime {
	logger: RedisLogger;
	signing: RedisSigning;
	publisher: Pick<RedisPublisher, 'publish'>;
	resolveGuild: (guildId: string) => Guild | undefined;
}

export interface RedisBinding {
	readonly name: string;
	readonly channel: string;
	handle(raw: string, runtime: RedisRuntime): Promise<void>;
}

export const DEFAULT_RESPONDER_ERROR_MESSAGE = '요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.';

export interface RedisResponderOptions<TRequest> {
	errorMessage?: string | ((request: TRequest, error: unknown) => string);
}

export type RedisRpcPayload<TContract extends RedisRpcContract> = Omit<RedisRpcResponse<TContract>, 'requestId' | 'guildId' | 'kind'>;

type GuildRpcContract = RedisRpcContract<z.ZodType<{ guildId: string }>, z.ZodType>;

export interface RedisResponderContext<TRequest> {
	guild: Guild;
	request: TRequest;
	logger: RedisLogger;
}

export interface RedisGlobalResponderContext<TRequest> {
	request: TRequest;
	logger: RedisLogger;
}

export type RedisResponderHandler<TContract extends RedisRpcContract> = (
	context: RedisResponderContext<RedisRpcRequest<TContract>>
) => Promise<RedisRpcPayload<TContract> | null>;

export type RedisGlobalResponderHandler<TContract extends RedisRpcContract> = (
	context: RedisGlobalResponderContext<RedisRpcRequest<TContract>>
) => Promise<RedisRpcPayload<TContract> | null>;

function parseMessage<TSchema extends z.ZodType>(
	raw: string,
	channel: string,
	name: string,
	kind: '요청' | '트리거',
	schema: TSchema,
	signed: boolean,
	runtime: RedisRuntime
): z.output<TSchema> | null {
	const { body, reason } = signed ? unwrapRedisMessage(runtime.signing, channel, raw) : { body: raw };
	if (body === null) {
		runtime.logger.warn(`${name} ${kind} 거부: 서명 검증 실패 (${reason})`);
		return null;
	}
	let payload: unknown;
	try {
		payload = JSON.parse(body);
	} catch {
		runtime.logger.debug(`${name} ${kind}이 JSON이 아니어서 무시: ${body.slice(0, 100)}`);
		return null;
	}
	const parsed = schema.safeParse(payload);
	if (!parsed.success) {
		runtime.logger.debug(`${name} ${kind} 페이로드 형식 불일치, 무시: ${body.slice(0, 100)}`);
		return null;
	}
	return parsed.data;
}

// 시계 차이로 앞선 메시지도 유효하므로, 한 메시지가 유효할 수 있는 가장 긴 시간만큼 기억해요.
const REPLAY_WINDOW_MS = 2 * REDIS_MESSAGE_MAX_AGE_MS;

function createReplayGuard(): (requestId: string) => boolean {
	const seen = new Map<string, number>();
	return (requestId) => {
		const now = Date.now();
		for (const [id, expiresAt] of seen) {
			if (expiresAt > now) break;
			seen.delete(id);
		}
		if (seen.has(requestId)) return false;
		seen.set(requestId, now + REPLAY_WINDOW_MS);
		return true;
	};
}

function errorText(message: RedisResponderOptions<never>['errorMessage'], request: unknown, error: unknown): string {
	if (typeof message === 'function') {
		return stripCustomEmoji((message as (request: unknown, error: unknown) => string)(request, error));
	}
	return stripCustomEmoji(message ?? DEFAULT_RESPONDER_ERROR_MESSAGE);
}

function buildResponder<TContract extends RedisRpcContract>(
	contract: TContract,
	options: RedisResponderOptions<RedisRpcRequest<TContract>>,
	run: (request: RedisRpcRequest<TContract>, runtime: RedisRuntime) => Promise<RedisRpcPayload<TContract> | null | undefined>,
	requiresGuild: boolean
): RedisBinding {
	const label = `${contract.name} 응답`;
	const firstSeen = createReplayGuard();
	return {
		name: contract.name,
		channel: contract.requestChannel,
		async handle(raw, runtime) {
			try {
				const request = parseMessage(
					raw,
					contract.requestChannel,
					contract.name,
					'요청',
					contract.requestSchema,
					true,
					runtime
				) as RedisRpcRequest<TContract> | null;
				if (!request) return;
				if (requiresGuild && !runtime.resolveGuild((request as unknown as { guildId: string }).guildId)) return;

				const correlation = pickRpcCorrelation(request);
				if (!firstSeen(correlation.requestId)) {
					runtime.logger.warn(`${contract.name} 요청 거부: 이미 처리한 requestId`);
					return;
				}
				const respond = (body: object) => runtime.publisher.publish(contract.responseChannel, { ...correlation, ...body }, label);
				try {
					const payload = await run(request, runtime);
					if (payload) respond(payload);
				} catch (error) {
					if (error instanceof AppError) {
						respond({ error: plainUserMessage(error), ...(error.code ? { code: error.code } : {}) });
						return;
					}
					const where = [correlation.guildId && `guild ${correlation.guildId}`, correlation.kind && `kind ${correlation.kind}`]
						.filter(Boolean)
						.join(', ');
					runtime.logger.error(
						`${contract.name} 요청 처리 실패${where ? ` (${where})` : ''}: ${error instanceof Error ? error.message : String(error)}`
					);
					respond({ error: errorText(options.errorMessage as RedisResponderOptions<never>['errorMessage'], request, error) });
				}
			} catch (error) {
				runtime.logger.error(`${contract.name} 응답자 내부 오류: ${error instanceof Error ? error.message : String(error)}`);
			}
		}
	};
}

export function createRedisResponder<TContract extends GuildRpcContract>(
	contract: TContract,
	handler: RedisResponderHandler<TContract>,
	options: RedisResponderOptions<RedisRpcRequest<TContract>> = {}
): RedisBinding {
	return buildResponder(
		contract,
		options,
		(request, runtime) => {
			const guild = runtime.resolveGuild((request as unknown as { guildId: string }).guildId) as Guild;
			// 대시보드 요청 응답도 서버 테마를 따라가도록 맥락을 열어요.
			return inGuildTheme(guild?.id, () => handler({ guild, request, logger: runtime.logger }));
		},
		true
	);
}

export function createGlobalRedisResponder<TContract extends RedisRpcContract>(
	contract: TContract,
	handler: RedisGlobalResponderHandler<TContract>,
	options: RedisResponderOptions<RedisRpcRequest<TContract>> = {}
): RedisBinding {
	return buildResponder(contract, options, (request, runtime) => handler({ request, logger: runtime.logger }), false);
}

export function createRedisEventListener<TContract extends RedisEventContract>(
	contract: TContract,
	handler: (context: { event: z.output<TContract['schema']>; logger: RedisLogger }) => Promise<void> | void
): RedisBinding {
	const firstSeen = contract.signed ? createReplayGuard() : null;
	return {
		name: contract.name,
		channel: contract.channel,
		async handle(raw, runtime) {
			try {
				const event = parseMessage(raw, contract.channel, contract.name, '트리거', contract.schema, contract.signed, runtime) as z.output<
					TContract['schema']
				> | null;
				if (event === null) return;
				if (firstSeen && !firstSeen(raw)) {
					runtime.logger.warn(`${contract.name} 트리거 거부: 이미 처리한 메시지`);
					return;
				}
				await handler({ event, logger: runtime.logger });
			} catch (error) {
				runtime.logger.error(`${contract.name} 처리 실패: ${error instanceof Error ? error.message : String(error)}`);
			}
		}
	};
}
