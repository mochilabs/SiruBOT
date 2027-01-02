import { ApplyOptions } from '@sapphire/decorators';
import { Events, Listener } from '@sapphire/framework';
import { ChannelType, Message } from 'discord.js';
import { getPanelChannel } from '../../../../services/guildSettings/channels.ts';
import { channelToggleValue, isChannelToggleActiveAnywhere } from '../../../../services/guildSettings/types.ts';
import { preprocessTtsMessage } from '../../application/chatTts.ts';
import type { CustomPlayer } from '../../../music/index.ts';
import { isMessageFeatureEnabled } from '../../../../services/guildSettings/modules.ts';
import * as guildChatPolicy from '../../../../services/guildSettings/chatPolicy.ts';
import { usageFeatureKey } from '@sirubot/utils/modules';

@ApplyOptions<Listener.Options>({
	event: Events.MessageCreate
})
export class ChatTtsListener extends Listener {
	public override async run(message: Message): Promise<void> {
		try {
			await this.handle(message);
		} catch (error) {
			this.container.logger.error(`[chatTts] unhandled error (guild ${message.guildId}): ${error}`);
		}
	}

	private async handle(message: Message): Promise<void> {
		if (!message.inGuild() || message.author.bot || message.webhookId) return;
		if (message.channel.type !== ChannelType.GuildText) return;

		const content = message.content?.trim();
		if (!content) return;
		if (!(await isMessageFeatureEnabled(this.container.guildService, message.guildId, 'chat-tts'))) return;

		// 고정 패널 채널에 쓰는 글은 곡 검색어라서, 채널별 설정과 상관없이 읽지 않아요.
		if ((await getPanelChannel(this.container.guildService, message.guildId)) === message.channelId) return;

		// 이미 플레이어가 있으면(연결 중 포함) 그 세션만 읽는다 — 다른 채널로 옮겨 가지 않는다
		let player = this.container.audio.getPlayer(message.guildId) as CustomPlayer | null | undefined;
		const needsJoin = !player;
		if (player && (!player.voiceChannelId || !player.connected)) return;
		if (player && message.member?.voice.channelId !== player.voiceChannelId) return;

		// 정책: siru_tts 설정 + 채널 값(없으면 서버 기본값). 기능이 어딘가에서 켜져 있으면
		// 이 플레이어 세션의 텍스트 채널도 읽되, 그 채널을 명시적으로 끈 경우는 존중해요.
		if (!this.container.ttsService.isEnabled()) return;
		const settings = await guildChatPolicy.getTtsSettings(this.container.guildService, message.guildId);
		const isSessionChannel = isChannelToggleActiveAnywhere(settings) && player?.textChannelId === message.channelId;
		if (!(channelToggleValue(settings, message.channelId) ?? (settings.enabled || isSessionChannel))) return;

		// 사용자 opt-in: /tts on으로 낭독 대상에 포함된 사용자만 읽는다
		const preset = await this.container.ttsUserSettings.get(message.guildId, message.author.id);
		if (!preset.enabled) return;

		// 접두사(기본 '!')·슬래시 명령어는 읽지 않는다
		const prefix = await guildChatPolicy.getCustomCommandPrefix(this.container.guildService, message.guildId);
		if (content.startsWith(prefix) || content.startsWith('/')) return;

		// 전처리 후 비어 있으면(첨부/스티커만 있는 메시지 등) 무시한다
		const text = preprocessTtsMessage(message);
		if (!text) return;

		if (needsJoin) {
			const voiceChannelId = message.member?.voice.channelId;
			if (!voiceChannelId) return;
			if (!(await guildChatPolicy.getTtsAutoJoin(this.container.guildService, message.guildId))) return;
			player = await this.container.chatTtsService.ensureVoiceSession(message.guildId, voiceChannelId, message.channelId);
			if (!player) return;
		}

		this.container.usageRecorder?.record(message.guildId, usageFeatureKey('msg', 'chat-tts'));
		await this.container.chatTtsService.handleMessage(message, text, preset);
	}
}
