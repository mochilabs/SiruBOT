import { container } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import { readChannelToggle } from '@sirubot/utils/guildSettingsContract';
import type { RepliableInteraction } from 'discord.js';
import { AppError } from './appError.ts';
import { checkCommandChannel, type CommandChannelScope } from './commandChannelGate.ts';

/** 버튼과 입력 창은 명령어 채널 제한(CommandChannelAllowed)을 지나지 않아서 여기서 같은 규칙을 확인해요. */
export async function assertCommandChannel(interaction: RepliableInteraction<'cached'>, scope: CommandChannelScope): Promise<void> {
	const { channel, channelId, guildId } = interaction;
	if (!channelId) return;
	const guild = await container.guildService.getGuild(guildId);
	const result = checkCommandChannel({
		scope,
		toggle: readChannelToggle(guild, scope),
		channelId: channel?.isThread() ? (channel.parentId ?? channelId) : channelId,
		panelChannelId: guild.panelChannelId
	});
	if (!result.allowed) throw new AppError('forbidden', `${emoji('info')} ${result.message}`, { ephemeral: true });
}
