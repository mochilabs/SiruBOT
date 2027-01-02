import { container } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import { sleep } from '@sirubot/utils/time';
import {
	AttachmentBuilder,
	MessageFlags,
	type ButtonInteraction,
	type MenuActionItemInteraction,
	type ContainerBuilder,
	type Message,
	type ModalSubmitInteraction,
	type StringSelectMenuInteraction
} from 'discord.js';
import { AppError } from '../../../lib/appError.ts';
import { TtsError, ttsErrorMessage } from '../application/ttsService.ts';
import { isDesignGone, LAB_LANGUAGES, type LabDraft, type LabProblem } from '../application/voiceLab.ts';
import { labVoiceId, type LabDesign, type LabLanguage, type LabVoice } from '../application/voiceLabClient.ts';
import {
	LAB_FIELDS,
	labCheckingView,
	labExpiredView,
	labForm,
	labListenText,
	labListView,
	labNameForm,
	labPickView,
	labPreviewText,
	labProblemView,
	labProgressView,
	labRemoveView,
	labRenameForm,
	labSavedView,
	labVoiceView
} from './views/voiceLabView.ts';

export type LabPress = ButtonInteraction<'cached'> | MenuActionItemInteraction<'cached'> | StringSelectMenuInteraction<'cached'>;
export type LabSubmit = ModalSubmitInteraction<'cached'>;
type LabInteraction = LabPress | LabSubmit;

/** 입력창은 3초 안에 띄워야 해서, 확인이 늦으면 건너뛰고 제출할 때 다시 봐요. */
const BEFORE_MODAL_MS = 1_500;

const payload = (view: ContainerBuilder) => ({
	components: [view],
	flags: [MessageFlags.IsComponentsV2] as const,
	allowedMentions: { parse: [] }
});
const draw = (interaction: LabInteraction, view: ContainerBuilder) => container.screenTurns.edit(interaction, payload(view));
const problemView = (problem: LabProblem) => labProblemView(problem, container.voiceLab.nextDailyReset());
const asAppError = (error: unknown) =>
	error instanceof TtsError ? new AppError('unavailable', `${emoji('error')} ${ttsErrorMessage(error)}`, { ephemeral: true, cause: error }) : error;

async function beforeModal<T>(work: Promise<T>, fallback: T): Promise<T> {
	return Promise.race([work.catch(() => fallback), sleep(BEFORE_MODAL_MS).then(() => fallback)]);
}

async function usedVoiceId(interaction: LabInteraction): Promise<string | null> {
	return (await container.ttsUserSettings.get(interaction.guildId, interaction.user.id)).voice;
}

/** `deferUpdate`를 마친 상호작용의 메시지를 내가 만든 목소리 목록으로 바꿔요. */
export async function showLabList(interaction: LabInteraction): Promise<void> {
	const { voiceLab, logger } = container;
	const userId = interaction.user.id;
	let voices: LabVoice[];
	try {
		voices = await voiceLab.voices(userId);
	} catch (error) {
		logger.warn(`[voice-lab] 목소리 목록을 불러오지 못했어요 (user ${userId}): ${error}`);
		return draw(interaction, problemView('down'));
	}
	const [left, draft, used] = await Promise.all([voiceLab.leftToday(userId), voiceLab.draft(userId), usedVoiceId(interaction)]);
	await draw(interaction, labListView({ voices, usedVoiceId: used, left, hasDraft: draft !== null }));
}

/** 그사이 지워졌으면 목록을 대신 보여 주고 null을 돌려줘요. */
async function findVoice(interaction: LabInteraction, voiceKey: string): Promise<LabVoice | null> {
	const voices = await container.voiceLab.voices(interaction.user.id).catch((error) => {
		throw asAppError(error);
	});
	const voice = voices.find(({ key }) => key === voiceKey);
	if (!voice) await showLabList(interaction);
	return voice ?? null;
}

export async function showLabVoice(interaction: LabInteraction, voiceKey: string): Promise<void> {
	const voice = await findVoice(interaction, voiceKey);
	if (voice) await draw(interaction, labVoiceView(voice, (await usedVoiceId(interaction)) === voice.id));
}

export async function useLabVoice(interaction: LabPress, voiceKey: string, use: boolean): Promise<void> {
	const voice = await findVoice(interaction, voiceKey);
	if (!voice) return;
	const current = await usedVoiceId(interaction);
	if (use || current === voice.id) {
		const saved = await container.ttsUserSettings.set(interaction.guildId, interaction.user.id, { voice: use ? voice.id : null });
		if (!saved) throw new AppError('conflict', `${emoji('error')} 설정을 저장하지 못했어요. 잠시 후 다시 시도해 주세요.`, { ephemeral: true });
	}
	await draw(interaction, labVoiceView(voice, use));
}

export async function playLabVoice(interaction: LabPress, voiceKey: string): Promise<void> {
	await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
	const userId = interaction.user.id;
	try {
		const [voices, audio] = await Promise.all([container.voiceLab.voices(userId), container.voiceLab.preview(userId, labVoiceId(voiceKey))]);
		const voice = voices.find(({ key }) => key === voiceKey);
		if (!voice) throw new TtsError('voice_not_found', 'lab voice disappeared');
		await interaction.editReply({
			content: labPreviewText(voice),
			files: [new AttachmentBuilder(audio, { name: 'voice.ogg' })],
			allowedMentions: { parse: [] }
		});
	} catch (error) {
		throw asAppError(error);
	}
}

export async function askLabRename(interaction: LabPress, voiceKey: string): Promise<void> {
	const voices = await beforeModal<LabVoice[]>(container.voiceLab.voices(interaction.user.id), []);
	await interaction.showModal(labRenameForm(voiceKey, voices.find(({ key }) => key === voiceKey)?.name ?? null));
}

function submittedName(interaction: LabSubmit): string {
	const name = interaction.fields.getTextInputValue(LAB_FIELDS.name).trim();
	if (!name) throw new AppError('invalid_input', `${emoji('error')} ${ttsErrorMessage(new TtsError('invalid_name', ''))}`, { ephemeral: true });
	return name;
}

export async function renameLabVoice(interaction: LabSubmit, voiceKey: string): Promise<void> {
	const name = submittedName(interaction);
	await interaction.deferUpdate();
	try {
		const voice = await container.voiceLab.rename(interaction.user.id, labVoiceId(voiceKey), name);
		await draw(interaction, labVoiceView(voice, (await usedVoiceId(interaction)) === voice.id));
	} catch (error) {
		if (error instanceof TtsError && error.code === 'voice_not_found') return showLabList(interaction);
		throw asAppError(error);
	}
}

export async function askLabRemoval(interaction: LabPress, voiceKey: string): Promise<void> {
	const voice = await findVoice(interaction, voiceKey);
	if (voice) await draw(interaction, labRemoveView(voice));
}

export async function removeLabVoice(interaction: LabPress, voiceKey: string): Promise<void> {
	const userId = interaction.user.id;
	const voiceId = labVoiceId(voiceKey);
	try {
		await container.voiceLab.remove(userId, voiceId);
	} catch (error) {
		throw asAppError(error);
	}
	// 라우터가 지운 목소리를 기본 음성으로 읽어 주므로, 설정을 못 돌려도 지우기는 끝난 거예요.
	await container.ttsUserSettings
		.clearVoice(userId, voiceId)
		.catch((error) => container.logger.warn(`[voice-lab] 지운 목소리를 설정에서 빼지 못했어요 (user ${userId}): ${error}`));
	await showLabList(interaction);
}

export async function askNewVoice(interaction: LabPress): Promise<void> {
	const { voiceLab } = container;
	const userId = interaction.user.id;
	const [problem, last] = await Promise.all([beforeModal(voiceLab.findProblem(userId), null), beforeModal(voiceLab.lastForm(userId), null)]);
	if (problem) await interaction.update(payload(problemView(problem)));
	else await interaction.showModal(labForm(last));
}

export async function submitNewVoice(interaction: LabSubmit): Promise<void> {
	const { voiceLab, logger } = container;
	const { fields, user } = interaction;
	const description = fields.getTextInputValue(LAB_FIELDS.description).trim();
	const picked = fields.getStringSelectValues(LAB_FIELDS.language)[0];
	const language: LabLanguage = LAB_LANGUAGES.find((value) => value === picked) ?? 'ko';
	await interaction.deferUpdate();
	await draw(interaction, labCheckingView());
	try {
		const started = await voiceLab.start({ userId: user.id, description, language, requestId: `interaction-${interaction.id}` });
		if (started.ok) await followDesign(interaction, started.draft, started.design);
		else await draw(interaction, problemView(started.problem));
	} catch (error) {
		logger.error(`[voice-lab] 만드는 화면을 이어 가지 못했어요 (user ${user.id}): ${error}`);
		await showLabList(interaction);
	}
}

/** 만들던 화면이나 아직 고르지 않은 후보를 다시 열어요. */
export async function resumeLabDesign(interaction: LabPress): Promise<void> {
	const { voiceLab } = container;
	const userId = interaction.user.id;
	const draft = await voiceLab.draft(userId);
	if (!draft) return draw(interaction, labExpiredView());
	let design: LabDesign;
	try {
		design = await voiceLab.getDesign(userId, draft.id);
	} catch (error) {
		if (!isDesignGone(error)) return draw(interaction, problemView('down'));
		await voiceLab.forgetDraft(userId, draft.id);
		return draw(interaction, labExpiredView());
	}
	await followDesign(interaction, draft, design);
}

async function followDesign(interaction: LabInteraction, draft: LabDraft, first: LabDesign): Promise<void> {
	const { voiceLab } = container;
	const userId = interaction.user.id;
	const listening = createListenMessage(interaction, draft);
	const end = await voiceLab.watch(userId, first, async (design) => {
		await draw(interaction, labProgressView(design, draft.description));
		await listening.add(design);
	});
	if (end.kind === 'stopped') return;
	if (end.kind === 'down') return draw(interaction, problemView('down'));
	if (end.kind === 'gone') {
		// 사용자가 그만뒀으면 초안도 없어요. 초안만 남았으면 라우터가 다시 켜져서 작업을 잃은 거예요.
		if ((await voiceLab.draft(userId))?.id !== draft.id) return showLabList(interaction);
		await voiceLab.settleFailed(userId, draft);
		return draw(interaction, problemView('failed'));
	}
	if (end.design.status === 'failed') {
		await voiceLab.settleFailed(userId, draft);
		return draw(interaction, problemView('failed'));
	}
	await listening.add(end.design);
	await draw(interaction, labPickView(end.design, draft.description, await voiceLab.leftToday(userId)));
}

/** 후보가 만들어지는 대로 나만 보는 메시지 하나에 음성 파일을 붙여 가요. */
function createListenMessage(interaction: LabInteraction, draft: LabDraft) {
	const sent = new Set<number>();
	let message: Message | null = null;
	return {
		async add(design: LabDesign): Promise<void> {
			const fresh = design.candidates.filter(({ id, status }) => status === 'ready' && !sent.has(id));
			if (fresh.length === 0) return;
			try {
				const files = await Promise.all(
					fresh.map(
						async ({ id }) =>
							new AttachmentBuilder(await container.voiceLab.candidateAudio(interaction.user.id, design.id, id), { name: `${id}.ogg` })
					)
				);
				message = message
					? await interaction.editReply({
							message: message.id,
							files,
							attachments: [...message.attachments.values()].map(({ id }) => ({ id }))
						})
					: await interaction.followUp({
							content: labListenText(draft.language),
							files,
							flags: [MessageFlags.Ephemeral],
							allowedMentions: { parse: [] }
						});
				for (const { id } of fresh) sent.add(id);
			} catch (error) {
				container.logger.warn(`[voice-lab] 후보 음성을 붙이지 못했어요 (design ${design.id}): ${error}`);
			}
		}
	};
}

export async function stopLabDesign(interaction: LabPress, designId: string): Promise<void> {
	await container.voiceLab.cancel(interaction.user.id, designId);
	await showLabList(interaction);
}

export async function askLabName(interaction: LabPress, designId: string, candidate: number): Promise<void> {
	const gone = await beforeModal(
		container.voiceLab.getDesign(interaction.user.id, designId).then(() => false, isDesignGone),
		false
	);
	if (gone) await interaction.update(payload(labExpiredView()));
	else await interaction.showModal(labNameForm(designId, candidate));
}

export async function saveLabVoice(interaction: LabSubmit, designId: string, candidate: number): Promise<void> {
	const name = submittedName(interaction);
	await interaction.deferUpdate();
	try {
		await draw(interaction, labSavedView(await container.voiceLab.save({ userId: interaction.user.id, designId, candidate, name })));
	} catch (error) {
		if (isDesignGone(error)) return draw(interaction, labExpiredView());
		if (error instanceof TtsError && error.code === 'voice_limit_reached') return draw(interaction, problemView('full'));
		throw asAppError(error);
	}
}
