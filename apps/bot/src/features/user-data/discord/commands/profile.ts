import { ApplyOptions } from '@sapphire/decorators';
import { Command, UserError } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import { ApplicationIntegrationType, ChatInputCommandInteraction, MessageFlags } from 'discord.js';
import { PROFILE_STYLES } from '../../../../lib/screenIds.ts';
import { sharedProfileCard, showProfileCard, showProfileManage } from '../profilePanel.ts';
import { announceMessage, PROFILE_STYLE_LABELS, type ProfileManageState } from '../views/profile.ts';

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
									PROFILE_STYLES.map((value) => ({
										name: PROFILE_STYLE_LABELS[value].en,
										name_localizations: { ko: PROFILE_STYLE_LABELS[value].ko },
										value
									}))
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
		if (subcommand === 'view') return this.view(interaction);
		if (subcommand === 'birthday-announce' && !interaction.guildId) {
			throw new UserError({
				identifier: 'profile_birthday_announce_not_in_guild',
				message: `${emoji('error')} 서버 안에서만 사용할 수 있어요.`,
				context: { ephemeral: true }
			});
		}
		await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
		await showProfileManage(interaction, await this.change(interaction, subcommand));
	}

	private async view(interaction: ChatInputCommandInteraction) {
		const target = interaction.options.getUser('user') ?? interaction.user;
		const picked = interaction.options.getString('style');
		const style = PROFILE_STYLES.find((value) => value === picked);
		// 나만보기를 직접 끈 때만 바로 채널에 올려요
		if (interaction.options.getBoolean('private') === false) {
			await interaction.deferReply();
			await interaction.editReply(await sharedProfileCard(interaction, target, style ?? 'dark'));
			return;
		}
		await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
		await showProfileCard(interaction, target, style);
	}

	/** 하위 명령이 하는 일을 마치고, 관리 화면 위에 보여줄 말을 돌려줘요. */
	private async change(interaction: ChatInputCommandInteraction, subcommand: string) {
		const { userProfile, birthday } = this.container;
		const userId = interaction.user.id;
		switch (subcommand) {
			case 'set-birthday': {
				const saved = await userProfile.setBirthday(
					userId,
					interaction.options.getInteger('month', true),
					interaction.options.getInteger('day', true)
				);
				if (saved) return `${emoji('success')} 생일을 저장했어요.`;
				throw new UserError({
					identifier: 'profile_invalid_birthday',
					message: `${emoji('error')} 존재하지 않는 날짜예요. 달에 맞는 날짜를 입력해 주세요.`,
					context: { ephemeral: true }
				});
			}
			case 'clear-birthday':
				return (await userProfile.clearBirthday(userId)) ? `${emoji('trash')} 생일을 지웠어요.` : `${emoji('info')} 등록된 생일이 없어요.`;
			case 'set-intro': {
				if (await userProfile.setIntro(userId, interaction.options.getString('intro', true))) return `${emoji('success')} 소개를 저장했어요.`;
				throw new UserError({
					identifier: 'profile_invalid_intro',
					message: `${emoji('error')} 소개는 1~120자로 입력해 주세요.`,
					context: { ephemeral: true }
				});
			}
			case 'clear-intro':
				return (await userProfile.clearIntro(userId)) ? `${emoji('trash')} 소개를 지웠어요.` : `${emoji('info')} 등록한 소개가 없어요.`;
			default: {
				const enabled = interaction.options.getBoolean('enabled', true);
				await birthday.setOptIn(interaction.guildId!, userId, enabled);
				return (state: ProfileManageState) => announceMessage(enabled, state.birthday !== null);
			}
		}
	}
}
