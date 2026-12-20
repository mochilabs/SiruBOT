import { UserError } from '@sapphire/framework';
import type { container } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import { MessageFlags, type ChatInputCommandInteraction } from 'discord.js';
import { notice } from '../../../lib/notice.ts';
import { TTS_PRONUNCIATION_MAX_ENTRIES } from '../application/ttsPronunciation.ts';
import { TtsError, ttsErrorMessage } from '../application/ttsService.ts';

export async function handleTtsPronunciation(
	services: typeof container,
	interaction: ChatInputCommandInteraction<'cached'>,
	subcommand: 'pronounce-add' | 'pronounce-remove' | 'pronounce-list'
): Promise<void> {
	const service = services.ttsPronunciation;
	const reply = (content: string) =>
		interaction.editReply({ flags: [MessageFlags.IsComponentsV2], allowedMentions: { parse: [] }, components: [notice(content)] });

	if (subcommand === 'pronounce-list') {
		const entries = await service.list(interaction.guildId);
		await reply(
			entries.length === 0
				? `${emoji('speech')} 등록된 발음이 없어요. \`/tts 발음추가\`로 추가할 수 있어요.`
				: `${emoji('speech')} **발음 사전** (${entries.length}/${TTS_PRONUNCIATION_MAX_ENTRIES})\n${entries.map((entry) => `• ${entry.term} → ${entry.reading}`).join('\n')}`
		);
		return;
	}

	const term = interaction.options.getString('word', true).trim();
	if (subcommand === 'pronounce-remove') {
		await reply(
			(await service.remove(interaction.guildId, term))
				? `${emoji('speech')} \`${term}\` 발음을 지웠어요.`
				: `${emoji('error')} 등록되지 않은 단어예요.`
		);
		return;
	}

	const reading = interaction.options.getString('reading', true).trim();
	if (!term || !reading) {
		await reply(`${emoji('error')} 단어와 읽기를 모두 입력해 주세요.`);
		return;
	}
	const result = await service.set(interaction.guildId, term, reading);
	await reply(
		result === 'ok'
			? `${emoji('speech')} 앞으로 \`${term}\`은(는) "${reading}"(으)로 읽을게요.`
			: result === 'limit'
				? `${emoji('error')} 발음은 서버당 ${TTS_PRONUNCIATION_MAX_ENTRIES}개까지 등록할 수 있어요. 안 쓰는 항목을 먼저 지워 주세요.`
				: `${emoji('error')} 발음을 저장하지 못했어요. 잠시 후 다시 시도해 주세요.`
	);
}

/**
 * 즉석 발화 — 봇이 음성 채널에 있어야 해요(자동 조인 없음). 음악이 있으면 오버레이, 없으면 단독 재생.
 * TTS 서버 미설정·합성 실패는 원인별로 안내해요.
 */
export async function handleTtsSpeak(services: typeof container, interaction: ChatInputCommandInteraction<'cached'>): Promise<void> {
	const text = interaction.options.getString('text', true).trim();
	if (!text) {
		throw new UserError({
			identifier: 'tts_say_empty',
			message: `${emoji('error')} 읽을 문장을 입력해 주세요.`,
			context: { ephemeral: true }
		});
	}

	if (!services.ttsService.isEnabled()) {
		throw new UserError({
			identifier: 'tts_say_not_configured',
			message: `${emoji('error')} 음성 낭독을 아직 사용할 수 없어요. 봇 운영자에게 문의해 주세요.`,
			context: { ephemeral: true }
		});
	}

	const player = services.audio.getPlayer(interaction.guildId);
	if (!player?.voiceChannelId || !player.connected) {
		throw new UserError({
			identifier: 'tts_say_not_in_voice',
			message: `${emoji('error')} 음성 채널에 연결돼 있어야 읽을 수 있어요. \`/재생\`으로 먼저 입장해 주세요.`,
			context: { ephemeral: true }
		});
	}

	const preset = await services.ttsUserSettings.get(interaction.guildId, interaction.user.id);
	if (interaction.member.voice.channelId !== player.voiceChannelId) {
		throw new UserError({
			identifier: 'tts_say_wrong_channel',
			message: `${emoji('error')} 봇과 같은 음성 채널에 들어온 뒤 말하기를 실행해 주세요.`,
			context: { ephemeral: true }
		});
	}
	try {
		const { mode, voiceId } = await services.chatTtsService.speakNow(player, text, preset, {
			userId: interaction.user.id,
			voiceOverride: interaction.options.getString('voice') ?? undefined,
			idempotencyKey: `interaction-${interaction.id}`
		});
		const credit = voiceId
			? (await services.ttsService.listVoices({ userId: interaction.user.id })).find((voice) => voice.id === voiceId)?.credit
			: null;
		await interaction.editReply({
			flags: [MessageFlags.IsComponentsV2],
			allowedMentions: { parse: [] },
			components: [
				notice(
					(mode === 'overlay'
						? `${emoji('volume_up')} 재생 중인 곡 위에 문장을 읽어요.`
						: `${emoji('volume_up')} 읽을게요. (음악이 시작되면 남은 문장은 곡 위로 옮겨 읽어요.)`) + (credit ? `\n-# ${credit}` : '')
				)
			]
		});
	} catch (error) {
		if (error instanceof TtsError) {
			throw new UserError({
				identifier: `tts_say_${error.code}`,
				message: `${emoji('error')} ${error.code === 'queue_full' || error.code === 'playback_failed' ? error.message : ttsErrorMessage(error)}`,
				context: { ephemeral: true }
			});
		}
		throw error;
	}
}
