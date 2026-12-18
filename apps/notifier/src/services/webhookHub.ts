import {
	ManagedRedisSubscriber,
	PendingRequestPool,
	socialWebhookCreateRpc,
	type SocialWebhookCreateRequest,
	type SocialWebhookCreateResponse
} from '@sirubot/utils';
import { unwrapRedisMessage, wrapRedisMessage } from '@sirubot/utils/redisEnvelope';
import { getLogger } from '../utils/logger.ts';
import type { NotifierRedis } from './redis.ts';

const logger = getLogger('webhook-hub');

const REQUEST_TIMEOUT_MS = 5_000;
const PENDING_LIMIT = 200;

export class SocialWebhookHub {
	private readonly signingKey: string;
	private readonly pending: PendingRequestPool<SocialWebhookCreateResponse>;
	private readonly pendingGuilds = new Map<string, string>();
	private readonly subscriber: ManagedRedisSubscriber | null;
	private subscriberStarted = false;

	constructor(
		private readonly redis: NotifierRedis,
		signingKey: string,
		redisUrl?: string
	) {
		this.signingKey = signingKey;
		this.pending = new PendingRequestPool<SocialWebhookCreateResponse>({
			capacity: PENDING_LIMIT,
			logger,
			timeoutResult: (requestId) => {
				const guildId = this.pendingGuilds.get(requestId) ?? '';
				this.pendingGuilds.delete(requestId);
				return { requestId, guildId, error: '봇 응답 없음. 서버 참여 및 연결 상태를 확인해 주세요.' };
			}
		});
		this.subscriber = redisUrl
			? new ManagedRedisSubscriber({
					name: '웹훅 생성 응답',
					url: redisUrl,
					logger,
					bindings: [{ channel: socialWebhookCreateRpc.responseChannel, onMessage: (raw) => this.handleResponse(raw) }]
				})
			: null;
	}

	private async ensureSubscription(): Promise<boolean> {
		if (!this.subscriber) return false;
		if (!this.subscriberStarted) {
			this.subscriberStarted = true;
			await this.subscriber.start();
		}
		return this.subscriber.isSubscribed;
	}

	private handleResponse(raw: string): void {
		const body = unwrapRedisMessage(this.signingKey, raw);
		if (!body) return;
		let parsedJson: unknown;
		try {
			parsedJson = JSON.parse(body);
		} catch {
			return;
		}
		const parsed = socialWebhookCreateRpc.responseSchema.safeParse(parsedJson);
		if (!parsed.success) return;
		const expectedGuildId = this.pendingGuilds.get(parsed.data.requestId);
		if (!expectedGuildId || parsed.data.guildId !== expectedGuildId) {
			if (expectedGuildId) {
				logger.warn(
					`웹훅 생성 응답 guildId 불일치 (requestId=${parsed.data.requestId}, expected=${expectedGuildId}, actual=${parsed.data.guildId})`
				);
			}
			return;
		}
		if (this.pending.resolve(parsed.data.requestId, parsed.data)) {
			this.pendingGuilds.delete(parsed.data.requestId);
		}
	}

	async requestWebhookCreate(request: SocialWebhookCreateRequest): Promise<SocialWebhookCreateResponse> {
		const subscribed = await this.ensureSubscription();
		const client = this.redis.getClient();
		if (!subscribed || !client) {
			return { requestId: request.requestId, guildId: request.guildId, error: '봇 연결 일시 불가 (관리자 문의)' };
		}
		if (this.pending.size >= PENDING_LIMIT) {
			return { requestId: request.requestId, guildId: request.guildId, error: '요청 과다. 잠시 후 다시 시도해 주세요.' };
		}
		this.pendingGuilds.set(request.requestId, request.guildId);
		const promise = this.pending.register(request.requestId, REQUEST_TIMEOUT_MS);
		void client
			.publish(socialWebhookCreateRpc.requestChannel, wrapRedisMessage(this.signingKey, request))
			.then(() => {
				logger.info(`웹훅 생성 요청 전송 (guildId=${request.guildId}, target=${request.targetChannelId})`);
			})
			.catch((error) => {
				if (
					this.pending.fail(request.requestId, {
						requestId: request.requestId,
						guildId: request.guildId,
						error: '알림 생성 요청 실패. 잠시 후 다시 시도해 주세요.'
					})
				) {
					this.pendingGuilds.delete(request.requestId);
				}
				logger.warn('웹훅 생성 요청 퍼블리시 실패:', String(error));
			});
		return promise;
	}

	async stop(): Promise<void> {
		this.pending.failAll((requestId) => ({ requestId, guildId: '', error: '서비스 재시작 중. 잠시 후 다시 시도해 주세요.' }));
		this.pendingGuilds.clear();
		if (this.subscriber) {
			await this.subscriber.stop();
		}
	}
}
