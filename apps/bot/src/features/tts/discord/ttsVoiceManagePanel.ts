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
import { confirmInFollowUp } from '../../../lib/confirmation.ts';
import { notice } from '../../../lib/notice.ts';
import { truncateText } from '../../../lib/text.ts';
import { ttsErrorMessage, type TtsService, type TtsVoice, type TtsVoiceRequester, type TtsVoiceVisibility } from '../application/ttsService.ts';
import { deleteVoiceOptions, publicVisibilityOptions, TTS_VOICE_VISIBILITY_LABELS } from './ttsVoiceConsent.ts';

const SELECT_ID = 'tts-voice-select';
const EDIT_ID = 'tts-voice-edit';
const VISIBILITY_ID = 'tts-voice-visibility';
const DELETE_ID = 'tts-voice-delete';
const SELECT_MAX = 25;
const NAME_MAX_LENGTH = 40;
const REFERENCE_TEXT_MAX_LENGTH = 200;
const V2 = [MessageFlags.IsComponentsV2] as MessageFlags.IsComponentsV2[];

function voiceLine(voice: TtsVoice): string {
	const visibility = voice.visibility ? TTS_VOICE_VISIBILITY_LABELS[voice.visibility] : '';
	return `• **${voice.name}** · ${[visibility, voice.languages.join(', ')].filter(Boolean).join(' · ')}\n-# \`${voice.id}\``;
}

export function voiceManagePanelView(voices: TtsVoice[], selectedId: string | null, banner?: string) {
	const selected = voices.find((voice) => voice.id === selectedId) ?? null;
	const lines = [
		`### ${emoji('speech')} 내 복제 음성 (${voices.length})`,
		voices.length === 0 ? '아직 만든 복제 음성이 없어요. `/tts 음성 복제`로 만들 수 있어요.' : voices.map(voiceLine).join('\n'),
		'-# 아래 목록에서 음성을 고르면 이름·대본 수정, 공개 범위 전환, 삭제를 할 수 있어요.'
	];
	if (banner) lines.unshift(banner, '');
	const view = notice(lines.join('\n'));
	if (voices.length > 0) {
		view.addActionRowComponents(
			new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
				new StringSelectMenuBuilder()
					.setCustomId(SELECT_ID)
					.setPlaceholder('관리할 복제 음성을 골라요')
					.addOptions(
						voices.slice(0, SELECT_MAX).map((voice) => ({
							label: truncateText(voice.name, 100),
							description: truncateText(
								[voice.visibility ? TTS_VOICE_VISIBILITY_LABELS[voice.visibility] : '', voice.languages.join(', ')]
									.filter(Boolean)
									.join(' · ') || '복제 음성',
								100
							),
							value: voice.id,
							default: voice.id === selected?.id
						}))
					)
			)
		);
		const isPublic = selected?.visibility === 'public';
		view.addActionRowComponents(
			new ActionRowBuilder<ButtonBuilder>().addComponents(
				new ButtonBuilder().setCustomId(EDIT_ID).setLabel('이름·대본 수정').setStyle(ButtonStyle.Primary).setDisabled(!selected),
				new ButtonBuilder()
					.setCustomId(VISIBILITY_ID)
					.setLabel(isPublic ? '나만 쓰기로 바꾸기' : '모두에게 공개')
					.setStyle(ButtonStyle.Secondary)
					.setDisabled(!selected),
				new ButtonBuilder().setCustomId(DELETE_ID).setLabel('삭제').setStyle(ButtonStyle.Danger).setDisabled(!selected)
			)
		);
	}
	return view;
}

export interface TtsVoiceManageDeps {
	ttsService: Pick<TtsService, 'listVoices' | 'updateVoice' | 'deleteVoice'>;
	logger: AppLogger;
}

export async function openTtsVoiceManagePanel(
	interaction: ChatInputCommandInteraction<'cached'>,
	requester: TtsVoiceRequester,
	deps: TtsVoiceManageDeps
): Promise<void> {
	const userId = interaction.user.id;
	const load = async () => (await deps.ttsService.listVoices({ userId })).filter((voice) => voice.kind === 'clone' && voice.ownerUserId === userId);

	let voices = await load();
	let selectedId: string | null = voices[0]?.id ?? null;
	const message = await interaction.editReply({
		components: [voiceManagePanelView(voices, selectedId)],
		flags: V2,
		allowedMentions: { parse: [] }
	});
	if (voices.length === 0) return;

	const refresh = async (banner?: string) => {
		voices = await load();
		if (!voices.some((voice) => voice.id === selectedId)) selectedId = voices[0]?.id ?? null;
		await interaction.editReply({
			components: [voiceManagePanelView(voices, selectedId, banner)],
			flags: V2,
			allowedMentions: { parse: [] }
		});
	};

	createComponentSession<ButtonInteraction | StringSelectMenuInteraction>(message, {
		owner: { userId },
		time: 10 * 60_000,
		idle: 3 * 60_000,
		onCollect: async (component) => {
			if (component.componentType === ComponentType.StringSelect) {
				selectedId = component.values[0] ?? null;
				await component.update({
					components: [voiceManagePanelView(voices, selectedId)],
					flags: V2,
					allowedMentions: { parse: [] }
				});
				return;
			}

			const selected = voices.find((voice) => voice.id === selectedId);
			if (!selected) {
				await component.deferUpdate();
				await refresh(`${emoji('error')} 선택한 복제 음성을 찾지 못했어요. 목록을 새로 불러왔어요.`);
				return;
			}

			if (component.customId === EDIT_ID) {
				const modalId = `tts-voice-edit-${randomUUID()}`;
				await component.showModal(
					new ModalBuilder()
						.setCustomId(modalId)
						.setTitle('복제 음성 수정')
						.addComponents(
							new ActionRowBuilder<TextInputBuilder>().addComponents(
								new TextInputBuilder()
									.setCustomId('name')
									.setLabel('새 이름')
									.setStyle(TextInputStyle.Short)
									.setMinLength(1)
									.setMaxLength(NAME_MAX_LENGTH)
									.setValue(selected.name.slice(0, NAME_MAX_LENGTH))
									.setRequired(true)
							),
							new ActionRowBuilder<TextInputBuilder>().addComponents(
								new TextInputBuilder()
									.setCustomId('reference_text')
									.setLabel('대본 (선택, 비우면 기존 유지)')
									.setStyle(TextInputStyle.Paragraph)
									.setMaxLength(REFERENCE_TEXT_MAX_LENGTH)
									.setRequired(false)
							)
						)
				);
				const submit = await component
					.awaitModalSubmit({ time: 5 * 60_000, filter: (i) => i.customId === modalId && i.user.id === userId })
					.catch(() => null);
				if (!submit) return;
				const name = submit.fields.getTextInputValue('name').trim();
				const referenceText = submit.fields.getTextInputValue('reference_text').trim() || undefined;
				if (!name) {
					await submit.reply({ content: `${emoji('error')} 이름을 입력해 주세요.`, flags: [MessageFlags.Ephemeral] });
					return;
				}
				await submit.deferUpdate();
				try {
					await deps.ttsService.updateVoice(selected.id, requester, { name, referenceText });
					await refresh(`${emoji('success')} 복제 음성 **${name}**의 정보를 수정했어요.`);
				} catch (error) {
					await refresh(`${emoji('error')} ${ttsErrorMessage(error)}`);
				}
				return;
			}

			if (component.customId === VISIBILITY_ID) {
				const next: TtsVoiceVisibility = selected.visibility === 'public' ? 'private' : 'public';
				await component.deferUpdate();
				if (next === 'public') {
					const answer = await confirmInFollowUp(component, publicVisibilityOptions(selected.name));
					if (!answer.confirmed) return;
					try {
						await deps.ttsService.updateVoice(selected.id, requester, { visibility: 'public' });
						await answer.finish(notice(`${emoji('success')} **${selected.name}** 음성을 모두에게 공개했어요.`));
						await refresh();
					} catch (error) {
						await answer.finish(notice(`${emoji('error')} ${ttsErrorMessage(error)}`));
					}
					return;
				}
				try {
					await deps.ttsService.updateVoice(selected.id, requester, { visibility: 'private' });
					await refresh(`${emoji('success')} **${selected.name}** 음성을 나만 쓰기로 바꿨어요.`);
				} catch (error) {
					await refresh(`${emoji('error')} ${ttsErrorMessage(error)}`);
				}
				return;
			}

			if (component.customId === DELETE_ID) {
				await component.deferUpdate();
				const answer = await confirmInFollowUp(component, deleteVoiceOptions(selected, true));
				if (!answer.confirmed) return;
				try {
					await deps.ttsService.deleteVoice(selected.id, requester);
					await answer.finish(notice(`${emoji('trash')} 복제 음성 **${selected.name}**을(를) 지웠어요.`));
					await refresh();
				} catch (error) {
					await answer.finish(notice(`${emoji('error')} ${ttsErrorMessage(error)}`));
				}
			}
		},
		onTimeout: async () => {
			await interaction
				.editReply({ components: [notice('이 화면은 시간이 지나 닫았어요. 다시 열려면 `/tts 음성 목록`을 써 주세요.')], flags: V2 })
				.catch(() => undefined);
		},
		logger: deps.logger
	});
}
