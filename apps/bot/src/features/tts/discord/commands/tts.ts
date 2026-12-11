import { channelToggleView, settingResultView, settingWarningView } from '../../../../lib/settingResult.ts';
import { ApplyOptions } from '@sapphire/decorators';
import { Command, UserError } from '@sapphire/framework';
import { ApplicationIntegrationType, ChatInputCommandInteraction, MessageFlags, PermissionFlagsBits } from 'discord.js';
import { emoji } from '@sirubot/utils';
import { collectOtherTextChannelIds } from '../../../../lib/textChannels.ts';
import { handleTtsPronunciation, handleTtsSpeak } from '../ttsCommandHandlers.ts';
import { buildTtsPanel } from '../ttsPanel.ts';
import { TTS_CLIP_MAX_CHARS } from '../../application/chatTts.ts';
import { TTS_PRONUNCIATION_READING_MAX, TTS_PRONUNCIATION_TERM_MAX } from '../../application/ttsPronunciation.ts';
import * as guildChatPolicy from '../../../../services/guildSettings/chatPolicy.ts';

@ApplyOptions<Command.Options>({
	enabled: true,
	name: 'tts',
	description: 'Toggle channel reading and manage your TTS settings.',
	fullCategory: ['일반']
})
export class TtsCommand extends Command {
	public override registerApplicationCommands(registry: Command.Registry) {
		registry.registerChatInputCommand((builder) => {
			builder
				.setIntegrationTypes(ApplicationIntegrationType.GuildInstall)
				.setName(this.name)
				.setNameLocalizations({ ko: 'tts' })
				.setDescription(this.description)
				.setDescriptionLocalizations({ ko: '채널 낭독 on/off와 내 TTS 설정을 관리해요.' })
				.addSubcommand((sub) =>
					sub
						.setName('on')
						.setNameLocalizations({ ko: '켜기' })
						.setDescription('Enable TTS reading for this channel.')
						.setDescriptionLocalizations({ ko: '현재 채널에서 보낸 메시지를 읽어드려요.' })
				)
				.addSubcommand((sub) =>
					sub
						.setName('off')
						.setNameLocalizations({ ko: '끄기' })
						.setDescription('Disable TTS reading for this channel.')
						.setDescriptionLocalizations({ ko: '현재 채널의 채팅 낭독을 꺼요.' })
				)
				.addSubcommand((sub) =>
					sub
						.setName('say')
						.setNameLocalizations({ ko: '말하기' })
						.setDescription('Speak a sentence in the voice channel.')
						.setDescriptionLocalizations({ ko: '음성 채널에 문장을 읽어줘요. 음악이 재생 중이면 곡 위에 겹쳐요.' })
						.addStringOption((option) =>
							option
								.setName('text')
								.setNameLocalizations({ ko: '내용' })
								.setDescription('Text to speak (up to 200 characters).')
								.setDescriptionLocalizations({ ko: '음성으로 읽을 문장이에요. (200자 이내)' })
								.setMinLength(1)
								.setMaxLength(TTS_CLIP_MAX_CHARS)
								.setRequired(true)
						)
				)
				.addSubcommand((sub) =>
					sub
						.setName('join')
						.setNameLocalizations({ ko: '입장알림' })
						.setDescription('Announce members who join the bot voice channel.')
						.setDescriptionLocalizations({ ko: '음성 채널에 누군가 입장하면 이름을 읽어줘요.' })
						.addBooleanOption((option) =>
							option
								.setName('enabled')
								.setNameLocalizations({ ko: '사용' })
								.setDescription('Turn join announcements on or off.')
								.setDescriptionLocalizations({ ko: '입장 알림을 켤지 꺼요.' })
								.setRequired(true)
						)
				)
				.addSubcommand((sub) =>
					sub
						.setName('leave')
						.setNameLocalizations({ ko: '퇴장알림' })
						.setDescription('Announce members who leave the bot voice channel.')
						.setDescriptionLocalizations({ ko: '음성 채널에서 누군가 나가면 이름을 읽어줘요.' })
						.addBooleanOption((option) =>
							option
								.setName('enabled')
								.setNameLocalizations({ ko: '사용' })
								.setDescription('Turn leave announcements on or off.')
								.setDescriptionLocalizations({ ko: '퇴장 알림을 켤지 꺼요.' })
								.setRequired(true)
						)
				)
				.addSubcommand((sub) =>
					sub
						.setName('pronounce-add')
						.setNameLocalizations({ ko: '발음추가' })
						.setDescription('Teach the bot how to read a word in this server.')
						.setDescriptionLocalizations({ ko: '서버에서 특정 단어를 어떻게 읽을지 알려줘요.' })
						.addStringOption((option) =>
							option
								.setName('word')
								.setNameLocalizations({ ko: '단어' })
								.setDescription('Word as written in chat.')
								.setDescriptionLocalizations({ ko: '채팅에 나오는 표기예요.' })
								.setMinLength(1)
								.setMaxLength(TTS_PRONUNCIATION_TERM_MAX)
								.setRequired(true)
						)
						.addStringOption((option) =>
							option
								.setName('reading')
								.setNameLocalizations({ ko: '읽기' })
								.setDescription('How it should sound.')
								.setDescriptionLocalizations({ ko: '실제로 읽을 소리예요.' })
								.setMinLength(1)
								.setMaxLength(TTS_PRONUNCIATION_READING_MAX)
								.setRequired(true)
						)
				)
				.addSubcommand((sub) =>
					sub
						.setName('pronounce-remove')
						.setNameLocalizations({ ko: '발음삭제' })
						.setDescription('Remove a pronunciation entry.')
						.setDescriptionLocalizations({ ko: '등록한 발음을 지워요.' })
						.addStringOption((option) =>
							option
								.setName('word')
								.setNameLocalizations({ ko: '단어' })
								.setDescription('Registered word to remove.')
								.setDescriptionLocalizations({ ko: '지울 단어예요.' })
								.setMinLength(1)
								.setMaxLength(TTS_PRONUNCIATION_TERM_MAX)
								.setRequired(true)
						)
				)
				.addSubcommand((sub) =>
					sub
						.setName('pronounce-list')
						.setNameLocalizations({ ko: '발음목록' })
						.setDescription('List the pronunciation entries of this server.')
						.setDescriptionLocalizations({ ko: '이 서버에 등록된 발음을 보여줘요.' })
				)
				.addSubcommand((sub) =>
					sub
						.setName('settings')
						.setNameLocalizations({ ko: '설정' })
						.setDescription('Open your personal TTS settings panel.')
						.setDescriptionLocalizations({ ko: '내 낭독 켜기/끄기, 음성, 위치 설정 패널을 열어요.' })
				);
		});
	}

	public override async chatInputRun(interaction: ChatInputCommandInteraction) {
		if (!interaction.inCachedGuild()) {
			throw new UserError({
				identifier: 'tts_no_guild',
				message: `${emoji('error')} 서버 안에서만 사용할 수 있어요.`,
				context: { ephemeral: true }
			});
		}

		const subcommand = interaction.options.getSubcommand(true);
		// 켜기/끄기는 채널 전체에 영향을 주는 길드 정책이라 서버 관리 권한이 필요해요.
		// 설정 패널과 즉석 발화는 자기 행동이라 누구나 쓸 수 있어요.
		if (subcommand !== 'settings' && subcommand !== 'say' && !interaction.memberPermissions.has(PermissionFlagsBits.ManageGuild)) {
			throw new UserError({
				identifier: 'tts_channel_permission',
				message: `${emoji('error')} 채널 낭독 on/off는 서버 관리 권한이 필요해요. 개인 설정은 \`/tts 설정\`을 사용해 주세요.`,
				context: { ephemeral: true }
			});
		}
		if (subcommand === 'on' && !this.container.ttsService.isEnabled()) {
			throw new UserError({
				identifier: 'tts_service_disabled',
				message: `${emoji('error')} TTS 서버가 연결되어 있지 않아서 낭독을 켤 수 없어요. 잠시 후 다시 시도해 주세요.`,
				context: { ephemeral: true }
			});
		}

		await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });

		if (subcommand === 'say') {
			await handleTtsSpeak(this.container, interaction);
			return;
		}

		if (subcommand === 'join' || subcommand === 'leave') {
			const enabled = interaction.options.getBoolean('enabled', true);
			const label = subcommand === 'join' ? '입장' : '퇴장';
			if (enabled && !this.container.ttsService.isEnabled()) {
				throw new UserError({
					identifier: 'tts_service_disabled',
					message: `${emoji('error')} TTS 서버가 연결되어 있지 않아서 ${label} 알림을 켤 수 없어요.`,
					context: { ephemeral: true }
				});
			}
			if (subcommand === 'join') await guildChatPolicy.setTtsJoinAnnounce(this.container.guildService, interaction.guildId, enabled);
			else await guildChatPolicy.setTtsLeaveAnnounce(this.container.guildService, interaction.guildId, enabled);
			await interaction.editReply({
				flags: [MessageFlags.IsComponentsV2],
				allowedMentions: { parse: [] },
				components: [
					settingResultView({
						icon: 'speech',
						title: `음성 채널 ${label} 알림 ${enabled ? '켜짐' : '꺼짐'}`,
						details: enabled ? [`봇이 있는 음성 채널에서 누군가 ${subcommand === 'join' ? '들어오면' : '나가면'} 이름을 읽어드려요.`] : []
					})
				]
			});
			return;
		}

		if (subcommand === 'pronounce-add' || subcommand === 'pronounce-remove' || subcommand === 'pronounce-list') {
			await handleTtsPronunciation(this.container, interaction, subcommand);
			return;
		}

		if (subcommand === 'settings') {
			await interaction.editReply({
				components: [await buildTtsPanel(this.container, interaction.guildId, interaction.user.id, interaction.channelId)],
				flags: [MessageFlags.IsComponentsV2],
				allowedMentions: { parse: [] }
			});
			return;
		}

		// 끄기로 all → channels를 만들 때 남길 목록을 위해 서버의 나머지 텍스트 채널을 모아요.
		const otherTextChannelIds = collectOtherTextChannelIds(interaction.guild, interaction.channelId);
		const enabled = subcommand === 'on';
		const result = await guildChatPolicy.setChannelTtsEnabled(
			this.container.guildService,
			interaction.guildId,
			interaction.channelId,
			enabled,
			otherTextChannelIds
		);

		if (!enabled) {
			await interaction.editReply({
				flags: [MessageFlags.IsComponentsV2],
				allowedMentions: { parse: [] },
				components: [
					channelToggleView({
						icon: 'speech',
						label: '채팅 낭독',
						enabled: false,
						channelId: interaction.channelId,
						mode: result.mode,
						channelCount: result.channelIds.length
					})
				]
			});
			return;
		}

		// 낭독은 채널 정책과 사용자 opt-in이 둘 다 켜져야 해요 — 켜기를 실행한 본인의
		// opt-in도 함께 켜서 "켰는데 왜 안 읽어요?"가 생기지 않게 해요.
		const saved = await this.container.ttsUserSettings.set(interaction.guildId, interaction.user.id, { enabled: true });
		const components = saved
			? [
					channelToggleView({
						icon: 'speech',
						label: '채팅 낭독',
						enabled: true,
						channelId: interaction.channelId,
						mode: result.mode,
						channelCount: result.channelIds.length,
						hint: '다른 분들의 메시지도 읽으려면 각자 `/tts 설정`에서 낭독을 켜 주세요.'
					})
				]
			: [
					settingWarningView('채팅 낭독은 켰지만 내 설정을 저장하지 못했어요', [
						`<#${interaction.channelId}> 채널의 낭독은 켜졌어요.`,
						'`/tts 설정`에서 내 낭독을 직접 켜 주세요.'
					])
				];
		await interaction.editReply({ flags: [MessageFlags.IsComponentsV2], allowedMentions: { parse: [] }, components });
	}
}
