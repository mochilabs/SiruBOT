import { UserError } from '@sapphire/framework';
import type { container } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import { MessageFlags, type Attachment, type AutocompleteInteraction, type ChatInputCommandInteraction } from 'discord.js';
import { notice } from '../../../lib/notice.ts';
import { isOwner } from '../../../lib/owners.ts';
import { truncateText } from '../../../lib/text.ts';
import { TtsError, ttsErrorMessage, type TtsVoice, type TtsVoiceVisibility } from '../application/ttsService.ts';

export type TtsVoiceSubcommand = 'clone' | 'edit' | 'delete' | 'list';

const CLONE_AUDIO_MAX_BYTES = 20 * 1024 * 1024;
const CLONE_DOWNLOAD_TIMEOUT_MS = 30_000;
const CLONE_AUDIO_EXTENSIONS = /\.(wav|mp3|ogg|oga|opus|flac|aac|m4a|mp4)$/i;
const LANGUAGE_LIST = /^[a-z]{2}(\s*,\s*[a-z]{2})*$/i;
const AUTOCOMPLETE_LIMIT = 25;

export const TTS_CLONE_RESPONSIBILITY_NOTICE =
	'-# 다른 사람의 목소리는 그 사람의 동의를 받은 경우에만 복제해 주세요. 복제한 음성을 어떻게 쓰는지에 대한 책임은 만든 사람에게 있어요.';

const VISIBILITY_LABELS: Record<TtsVoiceVisibility, string> = { private: '나만 쓰기', public: '모두에게 공개' };

function fail(identifier: string, message: string): never {
	throw new UserError({ identifier, message: `${emoji('error')} ${message}`, context: { ephemeral: true } });
}

function failFromTts(identifier: string, error: unknown): never {
	if (error instanceof TtsError) fail(`${identifier}_${error.code}`, ttsErrorMessage(error));
	throw error;
}

function readVisibility(interaction: ChatInputCommandInteraction<'cached'>): TtsVoiceVisibility | undefined {
	const value = interaction.options.getString('visibility');
	return value === 'private' || value === 'public' ? value : undefined;
}

function voiceLine(voice: TtsVoice): string {
	const visibility = voice.visibility ? VISIBILITY_LABELS[voice.visibility] : '';
	return `• **${voice.name}** · ${[visibility, voice.languages.join(', ')].filter(Boolean).join(' · ')}\n-# \`${voice.id}\``;
}

async function downloadAudio(attachment: Attachment): Promise<Blob> {
	const looksLikeAudio = attachment.contentType?.startsWith('audio/') || CLONE_AUDIO_EXTENSIONS.test(attachment.name);
	if (!looksLikeAudio) fail('tts_clone_not_audio', '오디오 파일만 복제할 수 있어요. WAV, MP3, OGG, FLAC 파일을 올려 주세요.');
	if (attachment.size > CLONE_AUDIO_MAX_BYTES) fail('tts_clone_too_large', ttsErrorMessage(new TtsError('audio_too_large', '')));
	let res: Response;
	try {
		res = await fetch(attachment.url, { signal: AbortSignal.timeout(CLONE_DOWNLOAD_TIMEOUT_MS) });
	} catch {
		fail('tts_clone_download', '올린 파일을 받지 못했어요. 잠시 후 다시 시도해 주세요.');
	}
	if (!res.ok) fail('tts_clone_download', '올린 파일을 받지 못했어요. 잠시 후 다시 시도해 주세요.');
	const audio = await res.blob();
	if (audio.size > CLONE_AUDIO_MAX_BYTES) fail('tts_clone_too_large', ttsErrorMessage(new TtsError('audio_too_large', '')));
	return audio;
}

/** `/tts 음성 …`: anyone may clone; the router enforces ownership and the per-user limit, bot owners act as admin. */
export async function handleTtsVoice(
	services: typeof container,
	interaction: ChatInputCommandInteraction<'cached'>,
	subcommand: TtsVoiceSubcommand
): Promise<void> {
	const tts = services.ttsService;
	if (!tts.isEnabled()) fail('tts_voice_not_configured', ttsErrorMessage(new TtsError('not_configured', '')));
	const userId = interaction.user.id;
	const requester = { requesterUserId: userId, isAdmin: isOwner(userId) };
	const reply = (content: string) =>
		interaction.editReply({ flags: [MessageFlags.IsComponentsV2], allowedMentions: { parse: [] }, components: [notice(content)] });

	if (subcommand === 'list') {
		const mine = (await tts.listVoices({ userId })).filter((voice) => voice.kind === 'clone' && voice.ownerUserId === userId);
		await reply(
			mine.length === 0
				? `${emoji('speech')} 아직 만든 복제 음성이 없어요. \`/tts 음성 복제\`로 만들 수 있어요.`
				: `${emoji('speech')} **내 복제 음성** (${mine.length})\n${mine.map(voiceLine).join('\n')}`
		);
		return;
	}

	if (subcommand === 'clone') {
		const name = interaction.options.getString('name', true).trim();
		if (!name) fail('tts_clone_missing_name', ttsErrorMessage(new TtsError('missing_name', '')));
		const languagesRaw = interaction.options.getString('languages')?.trim();
		if (languagesRaw && !LANGUAGE_LIST.test(languagesRaw))
			fail('tts_clone_languages', '언어는 ko, en, ja처럼 두 글자 코드를 쉼표로 이어서 적어 주세요.');
		const attachment = interaction.options.getAttachment('audio', true);
		const audio = await downloadAudio(attachment);
		const voice = await tts
			.cloneVoice({
				audio,
				filename: attachment.name,
				name,
				ownerUserId: userId,
				languages: languagesRaw ? languagesRaw.split(',').map((code) => code.trim().toLowerCase()) : undefined,
				visibility: readVisibility(interaction),
				referenceText: interaction.options.getString('reference_text')?.trim() || undefined
			})
			.catch((error: unknown) => failFromTts('tts_clone', error));
		await reply(
			[
				`${emoji('speech')} 복제 음성 **${voice.name}**을(를) 만들었어요. \`/tts 설정\`에서 고르거나 \`/tts 말하기\`의 음성으로 쓸 수 있어요.`,
				voiceLine(voice),
				TTS_CLONE_RESPONSIBILITY_NOTICE
			].join('\n')
		);
		return;
	}

	const voiceId = interaction.options.getString('voice', true);
	if (subcommand === 'delete') {
		await tts.deleteVoice(voiceId, requester).catch((error: unknown) => failFromTts('tts_clone_delete', error));
		await reply(`${emoji('speech')} 복제 음성을 지웠어요. 이 음성을 고른 설정은 기본 음성으로 읽어요.`);
		return;
	}

	const patch = {
		name: interaction.options.getString('name')?.trim() || undefined,
		visibility: readVisibility(interaction),
		referenceText: interaction.options.getString('reference_text')?.trim() || undefined
	};
	if (!patch.name && !patch.visibility && !patch.referenceText)
		fail('tts_clone_edit_empty', '바꿀 이름, 공개 범위, 대본 중 하나 이상을 입력해 주세요.');
	const updated = await tts.updateVoice(voiceId, requester, patch).catch((error: unknown) => failFromTts('tts_clone_edit', error));
	await reply(`${emoji('speech')} 복제 음성을 수정했어요.${updated ? `\n${voiceLine(updated)}` : ''}`);
}

function matches(voice: TtsVoice, typed: string): boolean {
	const query = typed.trim().toLowerCase();
	return !query || voice.name.toLowerCase().includes(query) || voice.id.toLowerCase().includes(query);
}

function choiceName(voice: TtsVoice): string {
	return truncateText([voice.name, voice.backend, voice.credit].filter(Boolean).join(' · '), 100);
}

/** `voice` options: playable voices for `/tts 말하기`, editable clones for `/tts 음성 수정|삭제`. */
export async function respondTtsVoiceAutocomplete(services: typeof container, interaction: AutocompleteInteraction): Promise<void> {
	const userId = interaction.user.id;
	const typed = interaction.options.getFocused();
	const editing = interaction.options.getSubcommandGroup(false) === 'voice';
	const admin = editing && isOwner(userId);
	const voices = await services.ttsService.listVoices({ userId, includePrivate: admin });
	const candidates = editing
		? voices.filter((voice) => voice.kind === 'clone' && (admin || voice.ownerUserId === userId))
		: voices.filter((voice) => voice.available);
	await interaction.respond(
		candidates
			.filter((voice) => matches(voice, typed) && voice.id.length <= 100)
			.slice(0, AUTOCOMPLETE_LIMIT)
			.map((voice) => ({ name: choiceName(voice), value: voice.id }))
	);
}
