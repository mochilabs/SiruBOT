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
	type ChatInputCommandInteraction,
	type StringSelectMenuInteraction
} from 'discord.js';
import { randomUUID } from 'node:crypto';
import type { AppLogger } from '../../../lib/appLogger.ts';
import { createComponentSession } from '../../../lib/componentSession.ts';
import { notice } from '../../../lib/notice.ts';
import { truncateText } from '../../../lib/text.ts';
import {
	TTS_PRONUNCIATION_MAX_ENTRIES,
	TTS_PRONUNCIATION_READING_MAX,
	TTS_PRONUNCIATION_TERM_MAX,
	type TtsPronunciationEntry,
	type TtsPronunciationService
} from '../application/ttsPronunciation.ts';
import { ttsDictionaryId } from './customIds.ts';

const SELECT_ID = ttsDictionaryId.encode('remove');
const ADD_ID = ttsDictionaryId.encode('add');
const SELECT_MAX = 25;
const V2 = [MessageFlags.IsComponentsV2] as MessageFlags.IsComponentsV2[];

function panelView(entries: TtsPronunciationEntry[], banner?: string) {
	const lines = [
		`### ${emoji('speech')} 발음 사전 (${entries.length}/${TTS_PRONUNCIATION_MAX_ENTRIES})`,
		entries.length === 0
			? '등록된 발음이 없어요. 아래 버튼으로 추가해 주세요.'
			: entries.map((entry) => `• ${entry.term} → ${entry.reading}`).join('\n'),
		'-# 채팅 낭독에서 이 서버의 단어를 등록한 소리로 읽어요.'
	];
	if (banner) lines.unshift(banner, '');
	const view = notice(lines.join('\n'));
	if (entries.length > 0) {
		view.addActionRowComponents(
			new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
				new StringSelectMenuBuilder()
					.setCustomId(SELECT_ID)
					.setPlaceholder('지울 단어를 골라요')
					.addOptions(
						entries
							.slice(0, SELECT_MAX)
							.map((entry) => ({ label: truncateText(`${entry.term} → ${entry.reading}`, 100), value: entry.term }))
					)
			)
		);
	}
	view.addActionRowComponents(
		new ActionRowBuilder<ButtonBuilder>().addComponents(
			new ButtonBuilder().setCustomId(ADD_ID).setLabel('단어 추가').setStyle(ButtonStyle.Primary)
		)
	);
	return view;
}

function input(customId: string, label: string, maxLength: number) {
	return new ActionRowBuilder<TextInputBuilder>().addComponents(
		new TextInputBuilder()
			.setCustomId(customId)
			.setLabel(label)
			.setStyle(TextInputStyle.Short)
			.setMinLength(1)
			.setMaxLength(maxLength)
			.setRequired(true)
	);
}

export async function openTtsDictionaryPanel(
	interaction: ChatInputCommandInteraction<'cached'>,
	deps: { ttsPronunciation: TtsPronunciationService; logger: AppLogger }
): Promise<void> {
	const guildId = interaction.guildId;
	const service = deps.ttsPronunciation;
	let entries = await service.list(guildId);
	const message = await interaction.editReply({ components: [panelView(entries)], flags: V2, allowedMentions: { parse: [] } });

	const refresh = async (banner?: string) => {
		entries = await service.list(guildId);
		await interaction.editReply({ components: [panelView(entries, banner)], flags: V2, allowedMentions: { parse: [] } });
	};

	createComponentSession<ButtonInteraction | StringSelectMenuInteraction>(message, {
		owner: { userId: interaction.user.id },
		time: 10 * 60_000,
		idle: 3 * 60_000,
		onCollect: async (component) => {
			if (component.componentType === ComponentType.StringSelect) {
				await component.deferUpdate();
				const term = component.values[0]!;
				const removed = await service.remove(guildId, term);
				await refresh(removed ? `${emoji('trash')} \`${term}\` 발음을 지웠어요.` : `${emoji('error')} 이미 지워졌거나 없는 단어예요.`);
				return;
			}
			const modalId = ttsDictionaryId.encode('form', { formId: randomUUID() });
			await component.showModal(
				new ModalBuilder()
					.setCustomId(modalId)
					.setTitle('발음 추가')
					.addComponents(
						input('term', '채팅에 나오는 표기', TTS_PRONUNCIATION_TERM_MAX),
						input('reading', '실제로 읽을 소리', TTS_PRONUNCIATION_READING_MAX)
					)
			);
			const submit = await component
				.awaitModalSubmit({ time: 5 * 60_000, filter: (i) => i.customId === modalId && i.user.id === component.user.id })
				.catch(() => null);
			if (!submit) return;
			const term = submit.fields.getTextInputValue('term').trim();
			const reading = submit.fields.getTextInputValue('reading').trim();
			if (!term || !reading) {
				await submit.reply({ content: `${emoji('error')} 단어와 읽기를 모두 입력해 주세요.`, flags: [MessageFlags.Ephemeral] });
				return;
			}
			await submit.deferUpdate();
			const result = await service.set(guildId, term, reading);
			await refresh(
				result === 'ok'
					? `${emoji('success')} 앞으로 \`${term}\`은(는) "${reading}"(으)로 읽을게요.`
					: result === 'limit'
						? `${emoji('error')} 발음은 서버당 ${TTS_PRONUNCIATION_MAX_ENTRIES}개까지예요. 안 쓰는 항목을 먼저 지워 주세요.`
						: `${emoji('error')} 발음을 저장하지 못했어요. 잠시 후 다시 시도해 주세요.`
			);
		},
		onTimeout: async () => {
			await interaction
				.editReply({ components: [notice('이 화면은 시간이 지나 닫았어요. 다시 열려면 `/tts 발음목록`을 써 주세요.')], flags: V2 })
				.catch(() => undefined);
		},
		logger: deps.logger
	});
}
