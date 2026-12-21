import { ApplyOptions } from '@sapphire/decorators';
import { Command, UserError } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import { ApplicationIntegrationType, ChatInputCommandInteraction, MessageFlags } from 'discord.js';
import { isValidBirthday } from '../../index.ts';
import { openProfilePanel } from '../profilePanel.ts';
import { presentProfileView, resolveBirthdayZodiacLabel, type ProfileCardPreset } from '../profilePresenter.ts';
import { birthdayAnnounceView, birthdayClearedView, birthdaySavedView, introClearedView, introSavedView } from '../views/profile.ts';

@ApplyOptions<Command.Options>({
	enabled: true,
	name: 'profile',
	description: 'View and manage your profile (birthday, zodiac, music stats).',
	fullCategory: ['일반']
})
export class ProfileCommand extends Command {
	public override registerApplicationCommands(registry: Command.Registry) {
		registry.registerChatInputCommand((builder) => {
			builder
				.setIntegrationTypes(ApplicationIntegrationType.GuildInstall)
				.setName(this.name)
				.setNameLocalizations({ ko: '프로필' })
				.setDescription(this.description)
				.setDescriptionLocalizations({ ko: '프로필(생일, 별자리, 음악 기록)을 확인하고 관리해요.' })
				.addSubcommand((sub) =>
					sub
						.setName('view')
						.setNameLocalizations({ ko: '보기' })
						.setDescription('Show a profile.')
						.setDescriptionLocalizations({ ko: '프로필을 보여줘요. 사용자를 지정하면 다른 사람의 프로필을 봐요.' })
						.addUserOption((option) =>
							option
								.setName('user')
								.setNameLocalizations({ ko: '유저' })
								.setDescription('The user to show the profile for.')
								.setDescriptionLocalizations({ ko: '프로필을 확인할 사용자예요. 비우면 내 프로필을 보여줘요.' })
								.setRequired(false)
						)
						.addBooleanOption((option) =>
							option
								.setName('private')
								.setNameLocalizations({ ko: '나만보기' })
								.setDescription('Show the response only to you.')
								.setDescriptionLocalizations({ ko: '이번 조회 결과만 나에게 보여줘요. 프로필 공개 범위는 바뀌지 않아요.' })
								.setRequired(false)
						)
						.addStringOption((option) =>
							option
								.setName('style')
								.setNameLocalizations({ ko: '스타일' })
								.setDescription('Profile card design.')
								.setDescriptionLocalizations({ ko: '프로필 카드 디자인이에요. 기본은 다크 퍼플 카드예요.' })
								.addChoices(
									{ name: 'Dark (default)', name_localizations: { ko: '다크 (기본)' }, value: 'dark' },
									{ name: 'Member pass ticket', name_localizations: { ko: '멤버 패스 티켓' }, value: 'ticket' },
									{ name: 'Dashboard (dark)', name_localizations: { ko: '대시보드 (다크)' }, value: 'dashboard' },
									{ name: 'Dashboard (light)', name_localizations: { ko: '대시보드 (라이트)' }, value: 'light' },
									{ name: 'Aura (banner colors)', name_localizations: { ko: '오라 (배너 색 번짐)' }, value: 'aura' }
								)
								.setRequired(false)
						)
				)
				.addSubcommand((sub) =>
					sub
						.setName('set-birthday')
						.setNameLocalizations({ ko: '생일설정' })
						.setDescription('Set my birthday (used for zodiac features).')
						.setDescriptionLocalizations({ ko: '내 생일을 등록해요. 별자리가 자동 계산돼요.' })
						.addIntegerOption((option) =>
							option
								.setName('month')
								.setNameLocalizations({ ko: '월' })
								.setDescription('Birth month (1-12).')
								.setDescriptionLocalizations({ ko: '생일 월 (1~12)' })
								.setMinValue(1)
								.setMaxValue(12)
								.setRequired(true)
						)
						.addIntegerOption((option) =>
							option
								.setName('day')
								.setNameLocalizations({ ko: '일' })
								.setDescription('Birth day (1-31).')
								.setDescriptionLocalizations({ ko: '생일 일 (1~31)' })
								.setMinValue(1)
								.setMaxValue(31)
								.setRequired(true)
						)
				)
				.addSubcommand((sub) =>
					sub
						.setName('clear-birthday')
						.setNameLocalizations({ ko: '생일삭제' })
						.setDescription('Delete my saved birthday.')
						.setDescriptionLocalizations({ ko: '등록한 생일을 지워요.' })
				)
				.addSubcommand((sub) =>
					sub
						.setName('birthday-announce')
						.setNameLocalizations({ ko: '생일축하' })
						.setDescription('Choose whether this server celebrates my birthday.')
						.setDescriptionLocalizations({ ko: '이 서버에서 내 생일을 축하받을지 정해요. 서버마다 따로 켜요.' })
						.addBooleanOption((option) =>
							option
								.setName('enabled')
								.setNameLocalizations({ ko: '받기' })
								.setDescription('On to be celebrated in this server, off to stop.')
								.setDescriptionLocalizations({ ko: '켜면 이 서버에서 축하해요. 끄면 더 이상 축하하지 않아요.' })
								.setRequired(true)
						)
				)
				.addSubcommand((sub) =>
					sub
						.setName('set-intro')
						.setNameLocalizations({ ko: '소개설정' })
						.setDescription('Set my one-line intro (shown on the profile card).')
						.setDescriptionLocalizations({ ko: '프로필 카드에 보여줄 한 줄 소개를 등록해요.' })
						.addStringOption((option) =>
							option
								.setName('intro')
								.setNameLocalizations({ ko: '소개' })
								.setDescription('Intro text (up to 120 characters).')
								.setDescriptionLocalizations({ ko: '소개 문구 (120자 이내)' })
								.setMaxLength(120)
								.setRequired(true)
						)
				)
				.addSubcommand((sub) =>
					sub
						.setName('manage')
						.setNameLocalizations({ ko: '관리' })
						.setDescription('Manage my birthday, intro and birthday celebration in one panel.')
						.setDescriptionLocalizations({ ko: '생일, 소개, 이 서버의 생일 축하를 한 화면에서 관리해요.' })
				)
				.addSubcommand((sub) =>
					sub
						.setName('clear-intro')
						.setNameLocalizations({ ko: '소개삭제' })
						.setDescription('Delete my saved intro.')
						.setDescriptionLocalizations({ ko: '등록한 소개를 지워요.' })
				);
		});
	}

	public override async chatInputRun(interaction: ChatInputCommandInteraction) {
		const subcommand = interaction.options.getSubcommand(true);

		if (subcommand === 'manage') {
			await openProfilePanel(interaction, {
				userProfile: this.container.userProfile,
				birthday: this.container.birthday,
				logger: this.container.logger
			});
			return;
		}

		if (subcommand === 'set-birthday') {
			await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
			const month = interaction.options.getInteger('month', true);
			const day = interaction.options.getInteger('day', true);
			if (!isValidBirthday(month, day)) {
				throw new UserError({
					identifier: 'profile_invalid_birthday',
					message: `${emoji('error')} 존재하지 않는 날짜예요. 달에 맞는 날짜를 입력해 주세요.`,
					context: { ephemeral: true }
				});
			}
			await this.container.userProfile.setBirthday(interaction.user.id, month, day);
			await interaction.editReply({
				components: [birthdaySavedView(month, day, resolveBirthdayZodiacLabel(month, day))],
				flags: [MessageFlags.IsComponentsV2]
			});
			return;
		}

		if (subcommand === 'birthday-announce') {
			if (!interaction.inCachedGuild()) {
				throw new UserError({
					identifier: 'profile_birthday_announce_not_in_guild',
					message: `${emoji('error')} 서버 안에서만 사용할 수 있어요.`,
					context: { ephemeral: true }
				});
			}
			await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
			const enabled = interaction.options.getBoolean('enabled', true);
			await this.container.birthday.setOptIn(interaction.guildId, interaction.user.id, enabled);
			const profile = await this.container.userProfile.getProfile(interaction.user.id);
			const hasBirthday = profile?.birthMonth != null && profile?.birthDay != null;
			await interaction.editReply({
				components: [birthdayAnnounceView(enabled, hasBirthday)],
				flags: [MessageFlags.IsComponentsV2]
			});
			return;
		}

		if (subcommand === 'clear-birthday') {
			await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
			const cleared = await this.container.userProfile.clearBirthday(interaction.user.id);
			await interaction.editReply({
				components: [birthdayClearedView(cleared)],
				flags: [MessageFlags.IsComponentsV2]
			});
			return;
		}

		if (subcommand === 'set-intro') {
			await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
			const intro = interaction.options.getString('intro', true);
			const saved = await this.container.userProfile.setIntro(interaction.user.id, intro);
			if (!saved) {
				throw new UserError({
					identifier: 'profile_invalid_intro',
					message: `${emoji('error')} 소개는 1~120자로 입력해 주세요.`,
					context: { ephemeral: true }
				});
			}
			await interaction.editReply({
				components: [introSavedView(intro)],
				flags: [MessageFlags.IsComponentsV2]
			});
			return;
		}

		if (subcommand === 'clear-intro') {
			await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
			const cleared = await this.container.userProfile.clearIntro(interaction.user.id);
			await interaction.editReply({
				components: [introClearedView(cleared)],
				flags: [MessageFlags.IsComponentsV2]
			});
			return;
		}

		const target = interaction.options.getUser('user') ?? interaction.user;
		const showPrivate = interaction.options.getBoolean('private') ?? target.id === interaction.user.id;
		const preset = (interaction.options.getString('style') ?? 'dark') as ProfileCardPreset;
		await interaction.deferReply({ flags: showPrivate ? [MessageFlags.Ephemeral] : undefined });

		await presentProfileView(
			{ userProfile: this.container.userProfile, dataApi: this.container.dataApi, audio: this.container.audio },
			interaction,
			target,
			showPrivate,
			preset
		);
	}
}
