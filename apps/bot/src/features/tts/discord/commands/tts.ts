import { channelToggleView, settingResultView, settingWarningView } from '../../../../lib/settingResult.ts';
import { ApplyOptions } from '@sapphire/decorators';
import { Command, UserError } from '@sapphire/framework';
import {
	ApplicationIntegrationType,
	AutocompleteInteraction,
	ChatInputCommandInteraction,
	MessageFlags,
	PermissionFlagsBits,
	type SlashCommandStringOption
} from 'discord.js';
import { emoji } from '@sirubot/utils';
import { handleTtsPronunciation, handleTtsSpeak } from '../ttsCommandHandlers.ts';
import { buildTtsPanel } from '../ttsPanel.ts';
import { handleTtsVoice, respondTtsVoiceAutocomplete, type TtsVoiceSubcommand } from '../ttsVoiceCloneHandlers.ts';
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
						.setDescriptionLocalizations({ ko: '현재 채널에서 보낸 메시지를 읽어요.' })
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
						.addStringOption((option) =>
							option
								.setName('voice')
								.setNameLocalizations({ ko: '음성' })
								.setDescription('Voice for this sentence only (defaults to your setting).')
								.setDescriptionLocalizations({ ko: '이번 문장만 읽을 음성이에요. 비우면 내 설정을 써요.' })
								.setAutocomplete(true)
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
						.setName('autojoin')
						.setNameLocalizations({ ko: '자동입장' })
						.setDescription('Join the voice channel automatically when a TTS user chats.')
						.setDescriptionLocalizations({ ko: '음악이 없어도 낭독 중인 사용자가 채팅하면 봇이 음성 채널에 들어와요.' })
						.addBooleanOption((option) =>
							option
								.setName('enabled')
								.setNameLocalizations({ ko: '사용' })
								.setDescription('Turn auto join on or off.')
								.setDescriptionLocalizations({ ko: '자동 입장을 켤지 꺼요.' })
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
				.addSubcommandGroup((group) =>
					group
						.setName('voice')
						.setNameLocalizations({ ko: '음성' })
						.setDescription('Clone and manage your own voices. Only clone voices you have consent to use.')
						.setDescriptionLocalizations({ ko: '내 목소리를 복제하고 관리해요. 동의받은 목소리만 복제해 주세요.' })
						.addSubcommand((sub) =>
							sub
								.setName('clone')
								.setNameLocalizations({ ko: '복제' })
								.setDescription('Clone a voice from an audio sample. You are responsible for how it is used.')
								.setDescriptionLocalizations({ ko: '오디오 샘플로 음성을 복제해요. 사용에 대한 책임은 만든 사람에게 있어요.' })
								.addAttachmentOption((option) =>
									option
										.setName('audio')
										.setNameLocalizations({ ko: '오디오' })
										.setDescription('A clear voice sample (WAV, MP3, OGG, FLAC; up to 20MB).')
										.setDescriptionLocalizations({ ko: '잡음 없는 목소리 샘플이에요. (WAV, MP3, OGG, FLAC, 20MB 이하)' })
										.setRequired(true)
								)
								.addStringOption((option) =>
									option
										.setName('name')
										.setNameLocalizations({ ko: '이름' })
										.setDescription('Display name of the voice.')
										.setDescriptionLocalizations({ ko: '음성 목록에 보일 이름이에요.' })
										.setMinLength(1)
										.setMaxLength(40)
										.setRequired(true)
								)
								.addStringOption((option) => visibilityOption(option))
								.addStringOption((option) =>
									option
										.setName('languages')
										.setNameLocalizations({ ko: '언어' })
										.setDescription('Comma-separated language codes, e.g. ko,en (default: ko).')
										.setDescriptionLocalizations({ ko: 'ko,en처럼 쉼표로 적어요. 비우면 한국어예요.' })
										.setMaxLength(20)
								)
								.addStringOption((option) => referenceTextOption(option))
						)
						.addSubcommand((sub) =>
							sub
								.setName('edit')
								.setNameLocalizations({ ko: '수정' })
								.setDescription('Rename a cloned voice or change who can use it.')
								.setDescriptionLocalizations({ ko: '복제 음성의 이름이나 공개 범위를 바꿔요.' })
								.addStringOption((option) => cloneVoiceOption(option))
								.addStringOption((option) =>
									option
										.setName('name')
										.setNameLocalizations({ ko: '이름' })
										.setDescription('New display name.')
										.setDescriptionLocalizations({ ko: '새 이름이에요.' })
										.setMinLength(1)
										.setMaxLength(40)
								)
								.addStringOption((option) => visibilityOption(option))
								.addStringOption((option) => referenceTextOption(option))
						)
						.addSubcommand((sub) =>
							sub
								.setName('delete')
								.setNameLocalizations({ ko: '삭제' })
								.setDescription('Delete a cloned voice.')
								.setDescriptionLocalizations({ ko: '복제 음성을 지워요.' })
								.addStringOption((option) => cloneVoiceOption(option))
						)
						.addSubcommand((sub) =>
							sub
								.setName('list')
								.setNameLocalizations({ ko: '목록' })
								.setDescription('List the voices you cloned.')
								.setDescriptionLocalizations({ ko: '내가 만든 복제 음성을 보여줘요.' })
						)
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

	public override async autocompleteRun(interaction: AutocompleteInteraction) {
		await respondTtsVoiceAutocomplete(this.container, interaction).catch(() => interaction.respond([]).catch(() => undefined));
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
		const group = interaction.options.getSubcommandGroup(false);
		// 켜기/끄기는 채널 전체에 영향을 주는 길드 정책이라 서버 관리 권한이 필요해요.
		// 설정 패널, 즉석 발화, 내 음성 관리는 자기 행동이라 누구나 쓸 수 있어요.
		const selfService = group === 'voice' || subcommand === 'settings' || subcommand === 'say';
		if (!selfService && !interaction.memberPermissions.has(PermissionFlagsBits.ManageGuild)) {
			throw new UserError({
				identifier: 'tts_channel_permission',
				message: `${emoji('error')} 채널 낭독 on/off는 서버 관리 권한이 필요해요. 개인 설정은 \`/tts 설정\`을 사용해 주세요.`,
				context: { ephemeral: true }
			});
		}
		if (subcommand === 'on' && !this.container.ttsService.isEnabled()) {
			throw new UserError({
				identifier: 'tts_service_disabled',
				message: `${emoji('error')} TTS 서버에 연결하지 못해서 낭독을 켤 수 없어요. 잠시 후 다시 시도해 주세요.`,
				context: { ephemeral: true }
			});
		}

		await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });

		if (group === 'voice') {
			await handleTtsVoice(this.container, interaction, subcommand as TtsVoiceSubcommand);
			return;
		}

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
					message: `${emoji('error')} TTS 서버에 연결하지 못해서 ${label} 알림을 켤 수 없어요.`,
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
						details: enabled ? [`봇이 있는 음성 채널에서 누군가 ${subcommand === 'join' ? '들어오면' : '나가면'} 이름을 읽어요.`] : []
					})
				]
			});
			return;
		}

		if (subcommand === 'autojoin') {
			const enabled = interaction.options.getBoolean('enabled', true);
			if (enabled && !this.container.ttsService.isEnabled()) {
				throw new UserError({
					identifier: 'tts_service_disabled',
					message: `${emoji('error')} TTS 서버에 연결하지 못해서 자동 입장을 켤 수 없어요.`,
					context: { ephemeral: true }
				});
			}
			await guildChatPolicy.setTtsAutoJoin(this.container.guildService, interaction.guildId, enabled);
			await interaction.editReply({
				flags: [MessageFlags.IsComponentsV2],
				allowedMentions: { parse: [] },
				components: [
					settingResultView({
						icon: 'speech',
						title: `TTS 자동 입장 ${enabled ? '켜짐' : '꺼짐'}`,
						details: enabled ? ['음성 채널에 있는 낭독 사용자가 채팅하면 봇이 그 채널에 들어와서 읽어요.'] : []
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

		// 이 채널 값만 기록해요. 다른 채널과 서버 기본값은 그대로예요.
		const enabled = subcommand === 'on';
		const result = await guildChatPolicy.setChannelFeatureEnabled(
			this.container.guildService,
			interaction.guildId,
			'tts',
			interaction.channelId,
			enabled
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
						defaultEnabled: result.enabled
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
						defaultEnabled: result.enabled,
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

type StringOption = SlashCommandStringOption;

function visibilityOption(option: StringOption): StringOption {
	return option
		.setName('visibility')
		.setNameLocalizations({ ko: '공개범위' })
		.setDescription('Who can use the voice (default: only you).')
		.setDescriptionLocalizations({ ko: '이 음성을 쓸 수 있는 사람이에요. 비우면 나만 써요.' })
		.addChoices(
			{ name: 'Only me', name_localizations: { ko: '나만 쓰기' }, value: 'private' },
			{ name: 'Everyone', name_localizations: { ko: '모두에게 공개' }, value: 'public' }
		);
}

function referenceTextOption(option: StringOption): StringOption {
	return option
		.setName('reference_text')
		.setNameLocalizations({ ko: '대본' })
		.setDescription('Exact transcript of the sample, for better quality.')
		.setDescriptionLocalizations({ ko: '샘플에서 말한 문장을 그대로 적으면 품질이 좋아져요.' })
		.setMaxLength(500);
}

function cloneVoiceOption(option: StringOption): StringOption {
	return option
		.setName('voice')
		.setNameLocalizations({ ko: '음성' })
		.setDescription('One of your cloned voices.')
		.setDescriptionLocalizations({ ko: '내가 만든 복제 음성이에요.' })
		.setAutocomplete(true)
		.setRequired(true);
}
