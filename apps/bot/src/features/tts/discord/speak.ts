import { container } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import { MessageFlags, type AutocompleteInteraction, type GuildMember, type RepliableInteraction } from 'discord.js';
import { AppError } from '../../../lib/appError.ts';
import { ensureUnblocked, type Blocker } from '../../../lib/blockedScreen.ts';
import { notice } from '../../../lib/notice.ts';
import { truncateText } from '../../../lib/text.ts';
import type { CustomPlayer } from '../../music/index.ts';
import { TTS_CLIP_MAX_CHARS, preprocessTtsText } from '../application/chatTts.ts';
import { TtsError, ttsErrorMessage } from '../application/ttsService.ts';

const AUTOCOMPLETE_LIMIT = 25;
const RETRY_LABEL = '들어왔어요, 다시 할게요';
const OWN_MESSAGE_CODES = new Set(['queue_full', 'playback_failed', 'rate_limited']);

async function findSpeakBlocker(member: GuildMember): Promise<Blocker | null> {
	const botVoiceChannelId = member.guild.members.me?.voice.channelId ?? null;
	const channelId = member.voice.channelId;
	if (channelId && (!botVoiceChannelId || channelId === botVoiceChannelId)) return null;
	return {
		message: botVoiceChannelId
			? `${emoji('volume_up')} 시루와 같은 음성 채널에 들어와 주세요. 지금은 <#${botVoiceChannelId}>에 있어요.`
			: `${emoji('volume_up')} 음성 채널에 먼저 들어가 주세요.`,
		retryLabel: RETRY_LABEL
	};
}

async function ensurePlayer(interaction: RepliableInteraction<'cached'>): Promise<CustomPlayer> {
	const existing = container.audio.getPlayer(interaction.guildId) as CustomPlayer | undefined;
	if (existing?.voiceChannelId && existing.connected) return existing;
	const { channel } = interaction.member.voice;
	if (channel && !channel.joinable) {
		throw new AppError('forbidden', `${emoji('error')} 이 음성 채널에 들어갈 권한이 없어요. 서버 관리자에게 부탁해 주세요.`, { ephemeral: true });
	}
	const player =
		channel && interaction.channelId
			? await container.chatTtsService.ensureVoiceSession(interaction.guildId, channel.id, interaction.channelId)
			: null;
	if (player) return player;
	throw new AppError('conflict', `${emoji('error')} 음성 채널에 들어가지 못했어요. 잠시 후 다시 시도해 주세요.`, { ephemeral: true });
}

/** `/말하기`와 메시지 메뉴 "소리 내어 읽기"가 함께 써요. 시루가 음성 채널에 없으면 부른 사람의 채널로 들어가요. */
export async function speak(interaction: RepliableInteraction<'cached'>, input: { text: string; voiceId?: string }): Promise<void> {
	const cleaned = preprocessTtsText(input.text, {
		memberName: (id) => interaction.guild.members.cache.get(id)?.displayName ?? null,
		roleName: (id) => interaction.guild.roles.cache.get(id)?.name ?? null,
		channelName: (id) => interaction.guild.channels.cache.get(id)?.name ?? null
	})
		.slice(0, TTS_CLIP_MAX_CHARS)
		.trim();
	if (!cleaned) throw new AppError('invalid_input', `${emoji('error')} 읽을 문장을 입력해 주세요.`, { ephemeral: true });
	if (!container.ttsService.isEnabled()) {
		throw new AppError('conflict', `${emoji('error')} ${ttsErrorMessage(new TtsError('not_configured', ''))}`, { ephemeral: true });
	}
	if (!(await ensureUnblocked(interaction, findSpeakBlocker, (button) => speak(button, input)))) return;

	await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
	const userId = interaction.user.id;
	const [player, preset] = [await ensurePlayer(interaction), await container.ttsUserSettings.get(interaction.guildId, userId)];
	try {
		const { mode, voiceId } = await container.chatTtsService.speakNow(player, cleaned, preset, {
			userId,
			voiceOverride: input.voiceId,
			idempotencyKey: `interaction-${interaction.id}`
		});
		const voices = await container.ttsService.listVoices({ userId });
		const credit = voices.find((voice) => voice.id === voiceId)?.credit;
		const message = mode === 'overlay' ? '재생 중인 곡 위에 문장을 읽어요.' : '읽을게요.';
		await interaction.editReply({
			flags: [MessageFlags.IsComponentsV2],
			allowedMentions: { parse: [] },
			components: [notice([`${emoji('volume_up')} ${message}`, credit ? `-# ${credit}` : null].filter(Boolean).join('\n'))]
		});
	} catch (error) {
		if (!(error instanceof TtsError)) throw error;
		const message = OWN_MESSAGE_CODES.has(error.code) ? error.message : ttsErrorMessage(error);
		throw new AppError('conflict', `${emoji('error')} ${message}`, { ephemeral: true });
	}
}

export async function respondSpeakVoices(interaction: AutocompleteInteraction): Promise<void> {
	const query = interaction.options.getFocused().trim().toLowerCase();
	const voices = await container.ttsService.listVoices({ userId: interaction.user.id });
	await interaction.respond(
		voices
			.filter((voice) => voice.available && voice.id.length <= 100)
			.filter((voice) => !query || voice.name.toLowerCase().includes(query) || voice.id.toLowerCase().includes(query))
			.slice(0, AUTOCOMPLETE_LIMIT)
			.map((voice) => ({ name: truncateText([voice.name, voice.backend, voice.credit].filter(Boolean).join(', '), 100), value: voice.id }))
	);
}
