import type { CollectedInteraction, InteractionCollector, Message, MessageComponentInteraction, MessageComponentType } from 'discord.js';
import { container } from '@sapphire/framework';
import type { AppLogger } from './appLogger.ts';
import { replyComponentError } from './componentErrors.ts';
import { inFreshGuildTheme } from './guildThemeScope.ts';
import { ownerOnly } from './ownerOnlyFilter.ts';

export interface CollectorSource {
	createMessageComponentCollector: Message['createMessageComponentCollector'] | ((options: never) => InteractionCollector<never>);
}

interface SessionOptionsBase<I extends MessageComponentInteraction> {
	time: number;
	idle?: number;
	componentType?: MessageComponentType;
	onCollect: (interaction: I, session: ComponentSession) => void | Promise<void>;
	onTimeout?: (session: ComponentSession) => void | Promise<void>;
	logger?: AppLogger;
}

export type ComponentSessionOptions<I extends MessageComponentInteraction> = SessionOptionsBase<I> &
	(
		| { filter: (interaction: MessageComponentInteraction) => boolean }
		| {
				owner: {
					userId: string;
					/** 남이 눌렀을 때 직접 열어 보라고 알려 줄 명령어예요. 여럿이 보는 화면에만 필요해요. */
					command?: string;
					accept?: (interaction: MessageComponentInteraction) => boolean;
				};
		  }
	);

export interface ComponentSession {
	readonly settled: boolean;
	settle(reason?: string): boolean;
}

export function createComponentSession<I extends MessageComponentInteraction = MessageComponentInteraction>(
	source: CollectorSource,
	options: ComponentSessionOptions<I>
): ComponentSession {
	const filter = 'owner' in options ? ownerOnly(options.owner.userId, options.owner) : options.filter;
	const collector = (source.createMessageComponentCollector as (o: object) => InteractionCollector<CollectedInteraction & I>)({
		filter,
		time: options.time,
		...(options.idle !== undefined ? { idle: options.idle } : {}),
		...(options.componentType !== undefined ? { componentType: options.componentType } : {})
	});

	let settled = false;
	const session: ComponentSession = {
		get settled() {
			return settled;
		},
		settle(reason) {
			if (settled) return false;
			settled = true;
			collector.stop(reason);
			return true;
		}
	};

	const messageId = (source as { id?: string }).id;
	const claim = messageId ? container.sessionMessages?.remember(messageId) : undefined;

	const report = (where: string) => (error: unknown) => {
		const message = `[componentSession] ${where} handler failed: ${error}`;
		if (options.logger) options.logger.error(message, error);
		else console.error(message, error);
	};

	// 컬렉터 콜백은 이전 상호작용 맥락의 옛 테마를 물려받으므로 매번 새로 읽어요.
	const guildId = (source as { guildId?: string | null }).guildId ?? null;
	collector.on('collect', (interaction) => {
		const fail = (error: unknown) => replyComponentError(interaction, error).catch(() => report('onCollect')(error));
		try {
			void inFreshGuildTheme(interaction.guildId ?? guildId, () => options.onCollect(interaction, session)).catch(fail);
		} catch (error) {
			void fail(error);
		}
	});
	collector.once('end', () => {
		if (settled) return;
		settled = true;
		// settle로 끝난 세션은 다음 화면을 그리는 중이라, 거듭 누른 버튼이 그 화면을 닫지 않게 남겨 둬요.
		if (messageId && claim) container.sessionMessages.forget(messageId, claim);
		try {
			void inFreshGuildTheme(guildId, () => options.onTimeout?.(session)).catch(report('onTimeout'));
		} catch (error) {
			report('onTimeout')(error);
		}
	});
	return session;
}
