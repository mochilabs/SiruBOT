import { emoji, type MemoryCategory } from '@sirubot/utils';
import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	ComponentType,
	MessageFlags,
	StringSelectMenuBuilder,
	type ButtonInteraction,
	type MenuActionItemInteraction,
	type OverflowMenuBuilder,
	type RepliableInteraction,
	type StringSelectMenuInteraction
} from 'discord.js';
import { overflowMenu } from '../../../lib/overflowMenu.ts';
import { confirmInFollowUp } from '../../../lib/confirmation.ts';
import { createComponentSession, type ComponentSession } from '../../../lib/componentSession.ts';
import type { AppLogger } from '../../../lib/appLogger.ts';
import { presentError } from '../../../lib/errorPresenter.ts';
import { expiredScreen } from '../../../lib/expiredScreen.ts';
import { notice } from '../../../lib/notice.ts';
import { aiMemoryId } from './customIds.ts';

const SESSION_TIME_MS = 10 * 60_000;
const SESSION_IDLE_MS = 3 * 60_000;
const SELECT_MAX = 25;
const OPTION_LABEL_MAX = 100;

const TOGGLE_ID = aiMemoryId.encode('toggle');
const CLEAR_ID = aiMemoryId.encode('clear');
const FORGET_ID = aiMemoryId.encode('forget');

const CATEGORY_LABELS: Record<MemoryCategory, string> = { facts: '사실', preferences: '선호', commitments: '약속' };

export interface AiMemoryPanelDeps {
	memory: {
		isOptedOut(userId: string): Promise<boolean>;
		setOptOut(userId: string, optOut: boolean): Promise<void>;
		listEntries(userId: string): Promise<{ category: MemoryCategory; text: string }[]>;
		forgetExact(userId: string, category: MemoryCategory, text: string): Promise<boolean>;
		forgetAll(userId: string): Promise<void>;
	};
	logger: AppLogger;
}

interface PanelState {
	optedOut: boolean;
	entries: { category: MemoryCategory; text: string }[];
}

function clip(text: string, max: number): string {
	return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function panelView(state: PanelState, banner?: string) {
	const { optedOut, entries } = state;
	const lines = [
		`### ${emoji('robot')} 내 AI 기억 (${entries.length})`,
		optedOut
			? '현재 **꺼짐**이에요. 시루는 새 기억을 저장하지 않고, 저장된 기억도 대화에 쓰지 않아요.'
			: '현재 **켜짐**이에요. 시루가 대화에서 기억할 만한 내용을 저장하고 대화에 써요.',
		'',
		entries.length > 0
			? entries.map((entry) => `- (${CATEGORY_LABELS[entry.category]}) ${clip(entry.text, 200)}`).join('\n')
			: '저장된 장기 기억이 없어요.',
		entries.length > SELECT_MAX ? `\n-# 항목이 많아서 아래 목록에는 앞의 ${SELECT_MAX}개만 보여요.` : '',
		'-# 시루와 대화하는 모든 서버에서 이 기억을 함께 써요.'
	];
	if (banner) lines.unshift(banner, '');

	const view = notice(lines.filter((line) => line !== '').join('\n'));
	if (entries.length > 0) {
		view.addActionRowComponents(
			new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
				new StringSelectMenuBuilder()
					.setCustomId(FORGET_ID)
					.setPlaceholder('지울 기억을 골라요')
					.addOptions(
						entries.slice(0, SELECT_MAX).map((entry, index) => ({
							label: clip(entry.text, OPTION_LABEL_MAX),
							description: CATEGORY_LABELS[entry.category],
							value: String(index)
						}))
					)
			)
		);
	}
	view.addActionRowComponents(
		new ActionRowBuilder<ButtonBuilder | OverflowMenuBuilder>().addComponents(
			new ButtonBuilder()
				.setCustomId(TOGGLE_ID)
				.setLabel(optedOut ? 'AI 기억 켜기' : 'AI 기억 끄기')
				.setStyle(ButtonStyle.Secondary),
			overflowMenu({ items: [{ label: '기억 모두 지우기', icon: emoji('trash'), danger: true, to: { customId: CLEAR_ID } }] })
		)
	);
	return view;
}

async function loadState(deps: AiMemoryPanelDeps, userId: string): Promise<PanelState> {
	const [optedOut, entries] = await Promise.all([deps.memory.isOptedOut(userId), deps.memory.listEntries(userId)]);
	return { optedOut, entries };
}

export async function openAiMemoryPanel(interaction: ButtonInteraction, deps: AiMemoryPanelDeps): Promise<void> {
	await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
	await showAiMemoryPanel(interaction, deps);
}

/** `deferReply`나 `deferUpdate`를 마친 상호작용의 답장에 내 AI 기억을 열어요. */
export async function showAiMemoryPanel(interaction: RepliableInteraction, deps: AiMemoryPanelDeps): Promise<void> {
	const userId = interaction.user.id;
	let state = await loadState(deps, userId);
	const flags = [MessageFlags.IsComponentsV2] as MessageFlags.IsComponentsV2[];
	const message = await interaction.editReply({ components: [panelView(state)], flags, allowedMentions: { parse: [] } });

	const refresh = async (session: ComponentSession, banner?: string) => {
		if (session.settled) return;
		state = await loadState(deps, userId);
		await interaction.editReply({ components: [panelView(state, banner)], flags, allowedMentions: { parse: [] } });
	};

	createComponentSession<ButtonInteraction | MenuActionItemInteraction | StringSelectMenuInteraction>(message, {
		owner: { userId },
		time: SESSION_TIME_MS,
		idle: SESSION_IDLE_MS,
		onCollect: async (component, session) => {
			if (component.componentType === ComponentType.StringSelect) {
				const picked = state.entries[Number(component.values[0])];
				await component.deferUpdate();
				let banner: string;
				try {
					const removed = picked ? await deps.memory.forgetExact(userId, picked.category, picked.text) : false;
					banner = removed ? `${emoji('trash')} 기억 하나를 지웠어요.` : `${emoji('info')} 이미 지워졌거나 바뀐 기억이에요.`;
				} catch (error) {
					deps.logger.error(`[aiMemory] 기억 삭제 실패 (user ${userId}): ${error}`);
					banner = `${emoji('error')} ${presentError(error, '기억을 지우지 못했어요. 잠시 후 다시 시도해 주세요.').message}`;
				}
				await refresh(session, banner);
				return;
			}
			if (component.customId === TOGGLE_ID) {
				await component.deferUpdate();
				const optedOut = !state.optedOut;
				await deps.memory.setOptOut(userId, optedOut);
				await refresh(session);
				await component.followUp({
					components: [notice(`${emoji('success')} AI 기억을 ${optedOut ? '껐어요' : '켰어요'}.`)],
					flags: [MessageFlags.IsComponentsV2, MessageFlags.Ephemeral]
				});
				return;
			}
			if (component.customId === CLEAR_ID) {
				await component.deferUpdate();
				const result = await confirmInFollowUp(component, {
					title: 'AI 기억을 모두 지울까요?',
					body: `장기 기억 ${state.entries.length}개와 최근 대화 요약을 지워요. 되돌릴 수 없어요.`,
					confirmLabel: '모두 지우기',
					confirmStyle: 'danger'
				});
				if (!result.confirmed) return;
				await deps.memory.forgetAll(userId);
				await result.finish(notice(`${emoji('trash')} AI 기억을 모두 지웠어요.`));
				await refresh(session);
			}
		},
		onTimeout: async () => {
			await interaction.editReply({ components: [expiredScreen('ai-memory')], flags }).catch(() => undefined);
		},
		logger: deps.logger
	});
}
