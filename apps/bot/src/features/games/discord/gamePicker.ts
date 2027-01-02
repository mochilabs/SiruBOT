import { MessageFlags, type RepliableInteraction } from 'discord.js';
import { gamePickerView } from './views/gamePicker.ts';

/** 명령이나 버튼에서 게임 고르기를 나만 보이는 새 메시지로 열어요. */
export async function openGamePicker(interaction: RepliableInteraction): Promise<void> {
	const payload = { components: [gamePickerView()], flags: [MessageFlags.IsComponentsV2, MessageFlags.Ephemeral] as const };
	if (interaction.deferred || interaction.replied) await interaction.followUp(payload);
	else await interaction.reply(payload);
}
