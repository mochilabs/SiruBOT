import { container } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import {
	FileUploadBuilder,
	LabelBuilder,
	ModalBuilder,
	RadioGroupBuilder,
	StringSelectMenuBuilder,
	TextInputBuilder,
	TextInputStyle,
	type Attachment,
	type ButtonInteraction,
	type ModalSubmitInteraction
} from 'discord.js';
import { randomUUID } from 'node:crypto';
import { AppError } from '../../../lib/appError.ts';
import { confirmInFollowUp } from '../../../lib/confirmation.ts';
import { josa } from '../../../lib/josa.ts';
import { notice } from '../../../lib/notice.ts';
import { TtsError, ttsErrorMessage, type TtsCloneInput, type TtsVoice, type TtsVoiceVisibility } from '../application/ttsService.ts';
import { ttsVoiceId } from './customIds.ts';
import { cloneConsentOptions, TTS_VOICE_VISIBILITY_LABELS } from './ttsVoiceConsent.ts';
import { TTS_PANEL_DEFAULT_LANG, TTS_PANEL_LANGUAGES } from './views/ttsView.ts';

const CLONE_AUDIO_MAX_BYTES = 20 * 1024 * 1024;
const CLONE_DOWNLOAD_TIMEOUT_MS = 30_000;
const CLONE_AUDIO_EXTENSIONS = /\.(wav|mp3|ogg|oga|opus|flac|aac|m4a|mp4)$/i;

export const TTS_VOICE_NAME_MAX = 40;
export const TTS_REFERENCE_TEXT_MAX = 500;
export const TTS_CLONE_CONSENT_VERSION = 1;

const TTS_CLONE_RESPONSIBILITY_NOTICE =
	'-# 다른 사람의 목소리는 그 사람의 동의를 받은 경우에만 복제해 주세요. 복제한 음성을 어떻게 쓰는지에 대한 책임은 만든 사람에게 있어요.';

type CloneRequest = Omit<TtsCloneInput, 'audio' | 'ownerUserId'> & { visibility: TtsVoiceVisibility; languages: string[] };

const fail = (message: string): never => {
	throw new AppError('invalid_input', `${emoji('error')} ${message}`, { ephemeral: true });
};

function cloneModal(formId: string): ModalBuilder {
	return new ModalBuilder()
		.setCustomId(formId)
		.setTitle('새 음성 만들기')
		.addLabelComponents(
			new LabelBuilder()
				.setLabel('목소리 파일')
				.setDescription('잡음 없는 WAV, MP3, OGG, FLAC 파일 (20MB까지)')
				.setFileUploadComponent(new FileUploadBuilder().setCustomId('audio').setMaxValues(1)),
			new LabelBuilder()
				.setLabel('이름')
				.setTextInputComponent(new TextInputBuilder().setCustomId('name').setStyle(TextInputStyle.Short).setMaxLength(TTS_VOICE_NAME_MAX)),
			new LabelBuilder().setLabel('누가 쓸 수 있나요?').setRadioGroupComponent(
				new RadioGroupBuilder().setCustomId('visibility').addOptions(
					(['private', 'public'] as const).map((value) => ({
						value,
						label: TTS_VOICE_VISIBILITY_LABELS[value],
						default: value === 'private'
					}))
				)
			),
			new LabelBuilder().setLabel('언어 (비우면 한국어)').setStringSelectMenuComponent(
				new StringSelectMenuBuilder()
					.setCustomId('languages')
					.setPlaceholder('녹음에서 쓴 언어를 골라요')
					.setMinValues(0)
					.setMaxValues(TTS_PANEL_LANGUAGES.length)
					.setRequired(false)
					.addOptions(TTS_PANEL_LANGUAGES.map(({ code, label }) => ({ label, value: code })))
			),
			new LabelBuilder()
				.setLabel('대본 (비워도 돼요)')
				.setDescription('녹음에서 말한 문장을 그대로 적으면 품질이 좋아져요.')
				.setTextInputComponent(
					new TextInputBuilder()
						.setCustomId('reference')
						.setStyle(TextInputStyle.Paragraph)
						.setRequired(false)
						.setMaxLength(TTS_REFERENCE_TEXT_MAX)
				)
		);
}

function validateAudio(attachment: Attachment | undefined): Attachment {
	if (!attachment) return fail(ttsErrorMessage(new TtsError('missing_audio', '')));
	const looksLikeAudio = attachment.contentType?.startsWith('audio/') || CLONE_AUDIO_EXTENSIONS.test(attachment.name);
	if (!looksLikeAudio) fail('오디오 파일만 복제할 수 있어요. WAV, MP3, OGG, FLAC 파일을 올려 주세요.');
	if (attachment.size > CLONE_AUDIO_MAX_BYTES) fail(ttsErrorMessage(new TtsError('audio_too_large', '')));
	return attachment;
}

export function readCloneForm(submitted: ModalSubmitInteraction<'cached'>): { attachment: Attachment; request: CloneRequest } {
	const attachment = validateAudio(submitted.fields.getUploadedFiles('audio')?.first());
	const name = submitted.fields.getTextInputValue('name').trim();
	if (!name) fail(ttsErrorMessage(new TtsError('missing_name', '')));
	const languages = submitted.fields.getStringSelectValues('languages');
	return {
		attachment,
		request: {
			filename: attachment.name,
			name,
			visibility: submitted.fields.getRadioGroup('visibility') === 'public' ? 'public' : 'private',
			languages: languages.length > 0 ? [...languages] : [TTS_PANEL_DEFAULT_LANG],
			referenceText: submitted.fields.getTextInputValue('reference').trim() || undefined
		}
	};
}

async function fetchAudio(attachment: Attachment): Promise<Blob> {
	const response = await fetch(attachment.url, { signal: AbortSignal.timeout(CLONE_DOWNLOAD_TIMEOUT_MS) }).catch(() => null);
	if (!response?.ok) return fail('올린 파일을 받지 못했어요. 잠시 후 다시 시도해 주세요.');
	const audio = await response.blob();
	if (audio.size > CLONE_AUDIO_MAX_BYTES) fail(ttsErrorMessage(new TtsError('audio_too_large', '')));
	return audio;
}

/** 입력창 → 동의 확인 → 복제 순서예요. 동의하기 전에는 파일을 받지 않아요. */
export async function createVoiceFromForm(button: ButtonInteraction<'cached'>): Promise<TtsVoice | null> {
	const formId = ttsVoiceId.encode('form', { formId: randomUUID() });
	await button.showModal(cloneModal(formId));
	const submitted = await button
		.awaitModalSubmit({ time: 10 * 60_000, filter: (form) => form.customId === formId && form.user.id === button.user.id })
		.catch(() => null);
	if (!submitted) return null;
	await submitted.deferUpdate();
	return cloneFromSubmission(submitted);
}

export async function cloneFromSubmission(submitted: ModalSubmitInteraction<'cached'>): Promise<TtsVoice | null> {
	const { attachment, request } = readCloneForm(submitted);
	const consent = await confirmInFollowUp(submitted, cloneConsentOptions({ ...request, sizeBytes: attachment.size }));
	if (!consent.confirmed) return null;
	container.logger.info(`[tts] clone consent accepted (v${TTS_CLONE_CONSENT_VERSION}, visibility ${request.visibility})`);
	try {
		const audio = await fetchAudio(attachment);
		const voice = await container.ttsService.cloneVoice({ ...request, audio, ownerUserId: submitted.user.id });
		await consent.finish(
			notice(
				[
					`${emoji('success')} 복제 음성 **${voice.name}**${josa(voice.name, '을/를')} 만들었어요. 내 목소리에서 고르면 바로 쓸 수 있어요.`,
					TTS_CLONE_RESPONSIBILITY_NOTICE
				].join('\n')
			)
		);
		return voice;
	} catch (error) {
		await consent.finish(notice(error instanceof AppError ? error.message : `${emoji('error')} ${ttsErrorMessage(error)}`));
		return null;
	}
}
