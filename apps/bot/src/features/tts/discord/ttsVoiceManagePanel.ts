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
import { AppError } from '../../../lib/appError.ts';
import { replyComponentError } from '../../../lib/componentErrors.ts';
import { createComponentSession } from '../../../lib/componentSession.ts';
import { confirmInFollowUp } from '../../../lib/confirmation.ts';
import { expiredScreen } from '../../../lib/expiredScreen.ts';
import { josa } from '../../../lib/josa.ts';
import { notice } from '../../../lib/notice.ts';
import { isOwner } from '../../../lib/owners.ts';
import { truncateText } from '../../../lib/text.ts';
import { TtsError, ttsErrorMessage, type TtsVoice } from '../application/ttsService.ts';
import { ttsVoiceId } from './customIds.ts';
import { openTtsPanel } from './ttsPanel.ts';
import { createVoiceFromForm, TTS_REFERENCE_TEXT_MAX, TTS_VOICE_NAME_MAX } from './ttsVoiceClone.ts';
import { deleteVoiceOptions, publicVisibilityOptions, voiceLanguagesText, voiceSummary } from './ttsVoiceConsent.ts';

const SELECT_MAX = 25;
const V2 = { flags: [MessageFlags.IsComponentsV2] as const, allowedMentions: { parse: [] } };

type VoiceAction = 'create' | 'edit' | 'visibility' | 'delete' | 'list' | 'home';

const button = (action: VoiceAction, label: string, style = ButtonStyle.Secondary) =>
	new ButtonBuilder().setCustomId(ttsVoiceId.encode(action)).setLabel(label).setStyle(style);
const buttonRow = (...buttons: ButtonBuilder[]) => new ActionRowBuilder<ButtonBuilder>().addComponents(buttons);

export function voiceListView(voices: TtsVoice[], feedback?: string) {
	const lines = [
		feedback,
		`### ${emoji('speech')} 내 복제 음성 (${voices.length})`,
		...(voices.length > 0
			? voices.map((voice) => `**${voice.name}**, ${voiceSummary(voice)}`)
			: ['아직 만든 복제 음성이 없어요. 새 음성 만들기로 만들 수 있어요.'])
	];
	const view = notice(lines.filter(Boolean).join('\n'));
	if (voices.length > 0) {
		view.addActionRowComponents(
			new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
				new StringSelectMenuBuilder()
					.setCustomId(ttsVoiceId.encode('select'))
					.setPlaceholder('관리할 음성을 골라요')
					.addOptions(
						voices.slice(0, SELECT_MAX).map((voice) => ({
							label: truncateText(voice.name, 100),
							description: truncateText(voiceSummary(voice), 100) || undefined,
							value: voice.id
						}))
					)
			)
		);
	}
	return view.addActionRowComponents(
		buttonRow(button('create', '새 음성 만들기', ButtonStyle.Primary).setEmoji(emoji('mic')), button('home', '내 목소리로'))
	);
}

export function voiceDetailView(voice: TtsVoice, feedback?: string) {
	const isPublic = voice.visibility === 'public';
	const visibility = isPublic ? `${emoji('globe')} 모두에게 공개` : `${emoji('lock')} 나만 쓰기`;
	const lines = [feedback, `### ${emoji('mic')} ${voice.name}`, [visibility, voiceLanguagesText(voice.languages)].filter(Boolean).join(', ')];
	return notice(lines.filter(Boolean).join('\n')).addActionRowComponents(
		buttonRow(
			button('edit', '이름과 대본 수정').setEmoji(emoji('speech')),
			button('visibility', isPublic ? '나만 쓰기로 바꾸기' : '모두에게 공개').setEmoji(emoji(isPublic ? 'lock' : 'globe')),
			button('delete', '지우기', ButtonStyle.Danger),
			button('list', '목록으로')
		)
	);
}

function editModal(formId: string, voice: TtsVoice): ModalBuilder {
	return new ModalBuilder()
		.setCustomId(formId)
		.setTitle('복제 음성 수정')
		.addComponents(
			new ActionRowBuilder<TextInputBuilder>().addComponents(
				new TextInputBuilder()
					.setCustomId('name')
					.setLabel('새 이름')
					.setStyle(TextInputStyle.Short)
					.setMaxLength(TTS_VOICE_NAME_MAX)
					.setValue(voice.name.slice(0, TTS_VOICE_NAME_MAX))
			),
			new ActionRowBuilder<TextInputBuilder>().addComponents(
				new TextInputBuilder()
					.setCustomId('reference')
					.setLabel('대본 (비우면 그대로 둬요)')
					.setStyle(TextInputStyle.Paragraph)
					.setMaxLength(TTS_REFERENCE_TEXT_MAX)
					.setRequired(false)
			)
		);
}

async function askVoiceEdit(component: ButtonInteraction<'cached'>, voice: TtsVoice) {
	const formId = ttsVoiceId.encode('form', { formId: randomUUID() });
	await component.showModal(editModal(formId, voice));
	const submitted = await component
		.awaitModalSubmit({ time: 5 * 60_000, filter: (form) => form.customId === formId && form.user.id === component.user.id })
		.catch(() => null);
	if (!submitted) return null;
	await submitted.deferUpdate();
	return {
		name: submitted.fields.getTextInputValue('name').trim() || undefined,
		referenceText: submitted.fields.getTextInputValue('reference').trim() || undefined
	};
}

/** `deferUpdate`나 `deferReply`를 마친 상호작용의 답장에 내 복제 음성 목록을 열어요. */
export async function openTtsVoiceManagePanel(interaction: RepliableInteraction<'cached'>): Promise<void> {
	const tts = container.ttsService;
	if (!tts.isEnabled()) {
		throw new AppError('conflict', `${emoji('error')} ${ttsErrorMessage(new TtsError('not_configured', ''))}`, { ephemeral: true });
	}
	const userId = interaction.user.id;
	const requester = { requesterUserId: userId, isAdmin: isOwner(userId) };
	let selectedId: string | null = null;

	const load = async () => (await tts.listVoices({ userId })).filter((voice) => voice.kind === 'clone' && voice.ownerUserId === userId);
	const draw = async (feedback?: string) => {
		const voices = await load();
		const selected = voices.find((voice) => voice.id === selectedId);
		if (!selected) selectedId = null;
		return interaction.editReply({ components: [selected ? voiceDetailView(selected, feedback) : voiceListView(voices, feedback)], ...V2 });
	};
	let expired = false;
	const show = async (feedback?: string) => {
		if (!expired) await draw(feedback);
	};

	const setVisibility = async (component: ButtonInteraction<'cached'>, voice: TtsVoice) => {
		await component.deferUpdate();
		if (voice.visibility === 'public') {
			await tts.updateVoice(voice.id, requester, { visibility: 'private' });
			await show(`${emoji('success')} 이제 나만 쓸 수 있어요.`);
			return;
		}
		const answer = await confirmInFollowUp(component, publicVisibilityOptions(voice.name));
		if (!answer.confirmed) return;
		try {
			await tts.updateVoice(voice.id, requester, { visibility: 'public' });
			await answer.finish(notice(`${emoji('success')} **${voice.name}** 음성을 모두에게 공개했어요.`));
		} catch (error) {
			await answer.finish(notice(`${emoji('error')} ${ttsErrorMessage(error)}`));
		}
		await show();
	};

	const remove = async (component: ButtonInteraction<'cached'>, voice: TtsVoice) => {
		await component.deferUpdate();
		const answer = await confirmInFollowUp(component, deleteVoiceOptions(voice, true));
		if (!answer.confirmed) return;
		try {
			await tts.deleteVoice(voice.id, requester);
			await answer.finish(notice(`${emoji('trash')} 복제 음성 **${voice.name}**${josa(voice.name, '을/를')} 지웠어요.`));
		} catch (error) {
			await answer.finish(notice(`${emoji('error')} ${ttsErrorMessage(error)}`));
		}
		await show();
	};

	const edit = async (component: ButtonInteraction<'cached'>, voice: TtsVoice) => {
		const patch = await askVoiceEdit(component, voice);
		if (!patch) return;
		await tts.updateVoice(voice.id, requester, patch);
		await show(`${emoji('success')} 복제 음성을 수정했어요.`);
	};

	createComponentSession<ButtonInteraction<'cached'> | StringSelectMenuInteraction<'cached'>>(await draw(), {
		owner: { userId, accept: (component) => ttsVoiceId.decode(component.customId) !== null },
		time: 10 * 60_000,
		idle: 5 * 60_000,
		logger: container.logger,
		onCollect: async (component, session) => {
			try {
				if (component.componentType === ComponentType.StringSelect) {
					selectedId = component.values[0] ?? null;
					await component.deferUpdate();
					await show();
					return;
				}
				const action = ttsVoiceId.decode(component.customId)?.action;
				if (action === 'home') {
					session.settle();
					await component.deferUpdate();
					await openTtsPanel(component);
					return;
				}
				if (action === 'create') {
					const created = await createVoiceFromForm(component);
					if (!created || session.settled) return;
					selectedId = created.id;
					await show();
					return;
				}
				const voice = selectedId ? (await load()).find(({ id }) => id === selectedId) : undefined;
				if (action === 'list' || !voice) {
					selectedId = null;
					await component.deferUpdate();
					await show(action === 'list' ? undefined : `${emoji('info')} 이미 지운 음성이에요.`);
				} else if (action === 'edit') await edit(component, voice);
				else if (action === 'visibility') await setVisibility(component, voice);
				else if (action === 'delete') await remove(component, voice);
			} catch (error) {
				const known = error instanceof TtsError ? new AppError('conflict', `${emoji('error')} ${ttsErrorMessage(error)}`) : error;
				await replyComponentError(component, known);
			}
		},
		onTimeout: async () => {
			expired = true;
			await interaction.editReply({ components: [expiredScreen('tts-voices')], ...V2 }).catch(() => undefined);
		}
	});
}
