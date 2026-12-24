import { UserError, container } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import {
	MessageFlags,
	type Attachment,
	type ButtonInteraction,
	type ChatInputCommandInteraction,
	type ModalSubmitInteraction,
	type RepliableInteraction,
	type StringSelectMenuInteraction
} from 'discord.js';
import { AppError } from '../../../lib/appError.ts';
import { assertCommandChannel } from '../../../lib/commandChannelAccess.ts';
import { MAX_IMAGE_BYTES, normalizeImageType } from '../../../lib/imageDataUrl.ts';
import { gateCommand } from '../../../lib/moduleGate.ts';
import { isModuleEnabled } from '../../../services/guildSettings/modules.ts';
import { runEmojiMakerSession } from './emojiMakerSession.ts';
import { EMOJI_FORM_FIELDS, emojiMakerModal } from './views/emojiMakerModal.ts';

type EmojiMakerEntry = ChatInputCommandInteraction<'cached'> | ButtonInteraction<'cached'> | StringSelectMenuInteraction<'cached'>;

const refuse = (identifier: string, message: string): never => {
	throw new UserError({ identifier: `emojimaker_${identifier}`, message: `${emoji('error')} ${message}`, context: { ephemeral: true } });
};

function assertEmojiMakerEnabled(): void {
	if (!container.emojiMaker.isEnabled()) refuse('disabled', '이 봇에서는 이모지 생성이 꺼져 있어요.');
}

/** 비전 모델에 보낼 수 있는 그림인지 확인해요. */
function assertImage(image: Attachment): void {
	if (!container.emojiMaker.canReadImages()) {
		refuse('image_disabled', '이 봇에서는 그림으로 이모지 만들기가 꺼져 있어요. 설명으로 만들어 주세요.');
	}
	if (!normalizeImageType(image.contentType) || image.size > MAX_IMAGE_BYTES) {
		refuse('bad_image', '10MB까지의 PNG, JPG, WEBP 그림만 쓸 수 있어요.');
	}
}

/** 설명과 그림을 확인한 뒤 후보를 그려요. 그림으로 만들면 결과는 만든 사람에게만 보여요. */
export async function startEmojiMaker(
	interaction: ChatInputCommandInteraction<'cached'> | ModalSubmitInteraction<'cached'>,
	description: string | null,
	image: Attachment | null
): Promise<void> {
	assertEmojiMakerEnabled();
	if (!description?.trim() && !image) refuse('empty', '그릴 내용을 쓰거나 그림을 올려 주세요.');
	if (image) assertImage(image);
	await interaction.deferReply(image ? { flags: [MessageFlags.Ephemeral] } : undefined);
	await runEmojiMakerSession(interaction, container.emojiMaker, container.logger, {
		description,
		imageUrl: image?.url ?? null,
		imageType: image?.contentType ?? null
	});
}

async function assertUsableHere(interaction: RepliableInteraction<'cached'>): Promise<void> {
	assertEmojiMakerEnabled();
	// 도움말 버튼은 ModuleEnabled를 지나지 않아서, 다 쓴 입력을 잃기 전에 여기서 막아요.
	const gate = await gateCommand('emojimaker', (moduleId) => isModuleEnabled(container.guildService, interaction.guildId, moduleId));
	if (!gate.allowed) throw new AppError('forbidden', gate.message, { ephemeral: true });
	await assertCommandChannel(interaction, 'commands');
}

/** 이모지 만들기 입력창을 열어요. 아직 응답하지 않은(defer 전) 상호작용이어야 해요. */
export async function openEmojiMaker(interaction: EmojiMakerEntry): Promise<void> {
	await assertUsableHere(interaction);
	await interaction.showModal(emojiMakerModal(container.emojiMaker.canReadImages()));
}

export async function submitEmojiMakerForm(submitted: ModalSubmitInteraction<'cached'>): Promise<void> {
	await assertUsableHere(submitted);
	const { fields } = submitted;
	const image = fields.fields.has(EMOJI_FORM_FIELDS.image) ? (fields.getUploadedFiles(EMOJI_FORM_FIELDS.image)?.first() ?? null) : null;
	try {
		await startEmojiMaker(submitted, fields.getTextInputValue(EMOJI_FORM_FIELDS.description), image);
	} catch (error) {
		// 진행 화면이 남지 않게 지워요. 이유는 전역 오류 처리가 만든 사람에게만 알려요.
		if (submitted.deferred) await submitted.deleteReply().catch(() => undefined);
		throw error;
	}
}
