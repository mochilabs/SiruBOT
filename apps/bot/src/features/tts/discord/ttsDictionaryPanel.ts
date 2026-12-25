import { container } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	ComponentType,
	MessageFlags,
	ModalBuilder,
	StringSelectMenuBuilder,
	TextInputBuilder,
	TextInputStyle,
	type ButtonInteraction,
	type RepliableInteraction,
	type StringSelectMenuInteraction
} from 'discord.js';
import { randomUUID } from 'node:crypto';
import { createComponentSession } from '../../../lib/componentSession.ts';
import { expiredScreen } from '../../../lib/expiredScreen.ts';
import { canManageGuild, missingPermissionMessage } from '../../../lib/manageGuild.ts';
import { notice } from '../../../lib/notice.ts';
import { truncateText } from '../../../lib/text.ts';
import {
	TTS_PRONUNCIATION_MAX_ENTRIES,
	TTS_PRONUNCIATION_READING_MAX,
	TTS_PRONUNCIATION_TERM_MAX,
	type TtsPronunciationEntry
} from '../application/ttsPronunciation.ts';
import { ttsDictionaryId } from './customIds.ts';
import { openTtsPanel } from './ttsPanel.ts';

const PAGE_SIZE = 10;
const V2 = { flags: [MessageFlags.IsComponentsV2] as const, allowedMentions: { parse: [] } };

const lastPageOf = (count: number) => Math.max(0, Math.ceil(count / PAGE_SIZE) - 1);
const button = (action: 'add' | 'prev' | 'next' | 'home') =>
	new ButtonBuilder().setCustomId(ttsDictionaryId.encode(action)).setStyle(ButtonStyle.Secondary);

export interface DictionaryViewProps {
	entries: TtsPronunciationEntry[];
	page: number;
	canManage: boolean;
	feedback?: string;
}

export function dictionaryView({ entries, page, canManage, feedback }: DictionaryViewProps) {
	const shown = entries.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
	const empty = canManage ? '등록된 발음이 없어요. 아래 버튼으로 추가해 주세요.' : '등록된 발음이 없어요.';
	const lines = [
		feedback,
		`### ${emoji('speech')} 발음 사전 (${entries.length}/${TTS_PRONUNCIATION_MAX_ENTRIES})`,
		...(shown.length > 0 ? shown.map((entry) => `\`${entry.term}\` → ${entry.reading}`) : [empty])
	];
	const view = notice(lines.filter(Boolean).join('\n'));
	if (canManage && shown.length > 0) {
		view.addActionRowComponents(
			new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
				new StringSelectMenuBuilder()
					.setCustomId(ttsDictionaryId.encode('remove'))
					.setPlaceholder('지울 단어를 골라요')
					.addOptions(shown.map((entry) => ({ label: truncateText(`${entry.term} → ${entry.reading}`, 100), value: entry.term })))
			)
		);
	}
	const actions = [button('home').setLabel('내 목소리로')];
	if (canManage) actions.unshift(button('add').setLabel('단어 추가').setEmoji(emoji('inbox_tray')).setStyle(ButtonStyle.Primary));
	if (entries.length > PAGE_SIZE) {
		actions.unshift(
			button('prev')
				.setEmoji(emoji('arrow_back'))
				.setDisabled(page === 0),
			button('next')
				.setEmoji(emoji('arrow_forward'))
				.setDisabled(page >= lastPageOf(entries.length))
		);
	}
	return view.addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(actions));
}

function input(customId: string, label: string, maxLength: number) {
	return new ActionRowBuilder<TextInputBuilder>().addComponents(
		new TextInputBuilder().setCustomId(customId).setLabel(label).setStyle(TextInputStyle.Short).setMinLength(1).setMaxLength(maxLength)
	);
}

async function askNewEntry(component: ButtonInteraction<'cached'>) {
	const formId = ttsDictionaryId.encode('form', { formId: randomUUID() });
	await component.showModal(
		new ModalBuilder()
			.setCustomId(formId)
			.setTitle('발음 추가')
			.addComponents(
				input('term', '채팅에 나오는 표기', TTS_PRONUNCIATION_TERM_MAX),
				input('reading', '실제로 읽을 소리', TTS_PRONUNCIATION_READING_MAX)
			)
	);
	const submitted = await component
		.awaitModalSubmit({ time: 5 * 60_000, filter: (form) => form.customId === formId && form.user.id === component.user.id })
		.catch(() => null);
	if (!submitted) return null;
	if (!canManageGuild(submitted)) {
		await submitted.reply({
			components: [notice(missingPermissionMessage())],
			flags: [MessageFlags.IsComponentsV2, MessageFlags.Ephemeral]
		});
		return null;
	}
	await submitted.deferUpdate();
	return { term: submitted.fields.getTextInputValue('term').trim(), reading: submitted.fields.getTextInputValue('reading').trim() };
}

async function saveEntry(guildId: string, { term, reading }: { term: string; reading: string }): Promise<string> {
	if (!term || !reading) return `${emoji('error')} 단어와 읽기를 모두 입력해 주세요.`;
	const result = await container.ttsPronunciation.set(guildId, term, reading);
	if (result === 'ok') return `${emoji('success')} \`${term}\` → ${reading}, 앞으로 이렇게 읽을게요.`;
	return result === 'limit'
		? `${emoji('error')} 발음은 서버당 ${TTS_PRONUNCIATION_MAX_ENTRIES}개까지예요. 안 쓰는 단어를 먼저 지워 주세요.`
		: `${emoji('error')} 발음을 저장하지 못했어요. 잠시 후 다시 시도해 주세요.`;
}

/** `deferUpdate`나 `deferReply`를 마친 상호작용의 답장에 발음 사전을 열어요. */
export async function openTtsDictionaryPanel(interaction: RepliableInteraction<'cached'>): Promise<void> {
	const { guildId } = interaction;
	const canManage = canManageGuild(interaction);
	let page = 0;

	const show = async (feedback?: string) => {
		const entries = await container.ttsPronunciation.list(guildId);
		page = Math.min(page, lastPageOf(entries.length));
		return interaction.editReply({ components: [dictionaryView({ entries, page, canManage, feedback })], ...V2 });
	};

	createComponentSession<ButtonInteraction<'cached'> | StringSelectMenuInteraction<'cached'>>(await show(), {
		owner: { userId: interaction.user.id, accept: (component) => ttsDictionaryId.decode(component.customId) !== null },
		time: 10 * 60_000,
		idle: 3 * 60_000,
		logger: container.logger,
		onCollect: async (component, session) => {
			const action = ttsDictionaryId.decode(component.customId)?.action;
			if (component.componentType === ComponentType.StringSelect) {
				await component.deferUpdate();
				if (!canManageGuild(component)) return;
				const term = component.values[0]!;
				const removed = await container.ttsPronunciation.remove(guildId, term);
				await show(removed ? `${emoji('trash')} \`${term}\` 발음을 지웠어요.` : `${emoji('info')} 이미 지운 단어예요.`);
				return;
			}
			if (action === 'add') {
				if (!canManageGuild(component)) {
					await component.deferUpdate();
					return;
				}
				const entry = await askNewEntry(component);
				if (!entry || session.settled) return;
				const feedback = await saveEntry(guildId, entry);
				const saved = (await container.ttsPronunciation.list(guildId)).findIndex(({ term }) => term === entry.term);
				if (saved >= 0) page = Math.floor(saved / PAGE_SIZE);
				await show(feedback);
				return;
			}
			await component.deferUpdate();
			if (action === 'home') {
				session.settle();
				await openTtsPanel(component);
				return;
			}
			page = Math.max(0, page + (action === 'next' ? 1 : -1));
			await show();
		},
		onTimeout: async () => {
			await interaction.editReply({ components: [expiredScreen('tts-dictionary')], ...V2 }).catch(() => undefined);
		}
	});
}
