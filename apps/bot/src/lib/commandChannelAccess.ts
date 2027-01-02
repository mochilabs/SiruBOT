import { container } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import { readChannelToggle } from '@sirubot/utils/guildSettingsContract';
import type { RepliableInteraction } from 'discord.js';
import { AppError } from './appError.ts';
import { checkCommandChannel, commandChannelScope, type CommandChannelScope } from './commandChannelGate.ts';
import { gateCommand } from './moduleGate.ts';
import { isModuleEnabled } from '../services/guildSettings/modules.ts';
import { settingsChannelId } from './settingsChannel.ts';

/** 버튼과 입력 창은 명령어 채널 제한(CommandChannelAllowed)을 지나지 않아서 여기서 같은 규칙을 확인해요. */
export async function assertCommandChannel(interaction: RepliableInteraction<'cached'>, scope: CommandChannelScope): Promise<void> {
	const { channel, channelId, guildId } = interaction;
	if (!channelId) return;
	const guild = await container.guildService.getGuild(guildId);
	const result = checkCommandChannel({
		scope,
		toggle: readChannelToggle(guild, scope),
		channelId: settingsChannelId(channel, channelId),
		panelChannelId: guild.panelChannelId
	});
	if (!result.allowed) throw new AppError('forbidden', `${emoji('info')} ${result.message}`, { ephemeral: true });
}

/** 명령 대신 버튼으로 여는 화면이 명령의 기능 스위치(ModuleEnabled)와 채널 제한을 그대로 따르게 해요. */
export async function assertCommandUsable(interaction: RepliableInteraction, commandName: string): Promise<void> {
	if (!interaction.inCachedGuild()) return;
	const gate = await gateCommand(commandName, (moduleId) => isModuleEnabled(container.guildService, interaction.guildId, moduleId));
	if (!gate.allowed) throw new AppError('forbidden', `${emoji('info')} ${gate.message}`, { ephemeral: true });
	const scope = commandChannelScope(commandName);
	if (scope) await assertCommandChannel(interaction, scope);
}
