import { ApplyOptions } from '@sapphire/decorators';
import { Subcommand } from '@sapphire/plugin-subcommands';
import { ApplicationIntegrationType, type ChatInputCommandInteraction, MessageFlags } from 'discord.js';
import { confirm } from '../../../../lib/confirmation.ts';
import { summarizeUserData } from '../../application/userDataService.ts';
import { eraseUserData, showPrivacyPanel } from '../privacyPanel.ts';
import { eraseConfirmation, type EraseScope } from '../views/privacy.ts';

@ApplyOptions<Subcommand.Options>({
	enabled: true,
	name: 'privacy',
	description: 'View or delete the data I store about you.',
	fullCategory: ['일반'],
	subcommands: [
		{ name: 'view', chatInputRun: 'chatInputView' },
		{ name: 'forget', chatInputRun: 'chatInputForget' },
		{ name: 'delete-account', chatInputRun: 'chatInputDeleteAccount' }
	]
})
export class PrivacyCommand extends Subcommand {
	public override registerApplicationCommands(registry: Subcommand.Registry) {
		registry.registerChatInputCommand((builder) => {
			builder
				.setIntegrationTypes(ApplicationIntegrationType.GuildInstall)
				.setName(this.name)
				.setNameLocalizations({ ko: '개인정보' })
				.setDescription(this.description)
				.setDescriptionLocalizations({ ko: '내 데이터를 확인하거나 지워요. (AI 기억, 프로필, 게임 전적)' })
				.addSubcommand((sub) =>
					sub
						.setName('view')
						.setNameLocalizations({ ko: '보기' })
						.setDescription('Show what data I store about you.')
						.setDescriptionLocalizations({ ko: '저장된 내 데이터 종류와 개수를 보여줘요.' })
				)
				.addSubcommand((sub) =>
					sub
						.setName('forget')
						.setNameLocalizations({ ko: '삭제' })
						.setDescription('Delete my stored data.')
						.setDescriptionLocalizations({ ko: '저장된 내 데이터를 지워요. 되돌릴 수 없어요.' })
				)
				.addSubcommand((sub) =>
					sub
						.setName('delete-account')
						.setNameLocalizations({ ko: '탈퇴' })
						.setDescription('Delete everything I store about you, including playlists and dashboard login.')
						.setDescriptionLocalizations({ ko: '플레이리스트와 대시보드 로그인까지 내 데이터를 모두 지워요. 되돌릴 수 없어요.' })
				);
		});
	}

	public async chatInputView(interaction: ChatInputCommandInteraction<'cached'>) {
		await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
		await showPrivacyPanel(interaction);
	}

	public async chatInputForget(interaction: ChatInputCommandInteraction<'cached'>) {
		await this.erase(interaction, 'settings');
	}

	public async chatInputDeleteAccount(interaction: ChatInputCommandInteraction<'cached'>) {
		await this.erase(interaction, 'account');
	}

	private async erase(interaction: ChatInputCommandInteraction<'cached'>, scope: EraseScope): Promise<void> {
		await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
		const summary = await summarizeUserData(this.container.db, interaction.user.id);
		const answer = await confirm(interaction, eraseConfirmation(scope, summary));
		if (answer.confirmed) await answer.finish(await eraseUserData(scope, interaction.user.id));
	}
}
