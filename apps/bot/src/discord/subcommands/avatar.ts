import { showAvatar } from '../../features/user-data/index.ts';
import { ChatInputCommandInteraction, MessageFlags, SlashCommandOptionsOnlyBuilder, SlashCommandSubcommandBuilder } from 'discord.js';

export const name = 'avatar';
export const ko = '아바타';
export const description = '사용자 아바타를 크게 보여줘요.';
export const descriptionEn = 'Show a user avatar in full size.';
export const preconditions: string[] = [];

export function build(sub: SlashCommandSubcommandBuilder): SlashCommandSubcommandBuilder {
	const named = sub.setName(name).setNameLocalizations({ ko }).setDescription(descriptionEn).setDescriptionLocalizations({ ko: description });
	withOptions(named);
	return named;
}

export function withOptions<T extends SlashCommandSubcommandBuilder | SlashCommandOptionsOnlyBuilder>(builder: T): void {
	builder
		.addUserOption((option) =>
			option
				.setName('user')
				.setNameLocalizations({ ko: '유저' })
				.setDescription('The user whose avatar to show.')
				.setDescriptionLocalizations({ ko: '아바타를 확인할 사용자예요.' })
		)
		.addBooleanOption((option) =>
			option
				.setName('server')
				.setNameLocalizations({ ko: '서버아바타' })
				.setDescription('Show server-specific avatar if available.')
				.setDescriptionLocalizations({ ko: '서버 아바타가 있으면 서버 아바타를 보여줘요.' })
		);
}

export async function run(interaction: ChatInputCommandInteraction<'cached'>): Promise<void> {
	const user = interaction.options.getUser('user') ?? interaction.user;
	const kind = interaction.options.getBoolean('server') ? 'server' : 'user';
	await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
	await showAvatar(interaction, user, { kind });
}
