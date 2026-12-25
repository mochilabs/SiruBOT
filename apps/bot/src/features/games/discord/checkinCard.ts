import { container } from '@sapphire/framework';
import { MessageFlags, type RepliableInteraction } from 'discord.js';
import { isModuleEnabled } from '../../../services/guildSettings/modules.ts';
import { checkinView } from './views/checkin.ts';

/** 새 답장으로 출석하고, 결과를 모두에게 보여줘요. */
export async function openCheckin(interaction: RepliableInteraction): Promise<void> {
	await interaction.deferReply();
	const userId = interaction.user.id;
	const [{ checkedIn, streak }, showFortuneLink] = await Promise.all([
		container.gameRecords.doCheckin(userId),
		isModuleEnabled(container.guildService, interaction.guildId, 'fun')
	]);
	await interaction.editReply({
		flags: MessageFlags.IsComponentsV2,
		components: [checkinView({ userId, streak, alreadyCheckedIn: checkedIn, showFortuneLink })],
		allowedMentions: { parse: [] }
	});
}
