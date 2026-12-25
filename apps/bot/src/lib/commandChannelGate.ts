import { type ChannelToggle, resolveChannelToggle } from '@sirubot/utils/guildSettingsContract';
import { ALWAYS_ALLOWED_COMMANDS, commandModule } from '@sirubot/utils/modules';

const DEV_ONLY_COMMANDS: readonly string[] = ['dev'];

/** Which channel toggle limits a command, or null when it may run anywhere. */
export type CommandChannelScope = 'musicCommands' | 'commands';

const SCOPE_LABEL: Record<CommandChannelScope, string> = {
	musicCommands: '음악 명령어',
	commands: '명령어'
};

/**
 * Music commands follow the music toggle, everything else the general one. Admin commands
 * (settings, purge) and help stay usable everywhere so a wrong setting never locks admins out.
 */
export function commandChannelScope(commandName: string): CommandChannelScope | null {
	if (ALWAYS_ALLOWED_COMMANDS.includes(commandName) || DEV_ONLY_COMMANDS.includes(commandName)) return null;
	const moduleId = commandModule(commandName);
	if (moduleId === 'admin') return null;
	return moduleId === 'music' ? 'musicCommands' : 'commands';
}

export type CommandChannelResult = { allowed: true } | { allowed: false; message: string };

export function checkCommandChannel(options: {
	scope: CommandChannelScope;
	toggle: ChannelToggle;
	channelId: string;
	panelChannelId: string | null;
}): CommandChannelResult {
	const { scope, toggle, channelId, panelChannelId } = options;
	const isPanel = panelChannelId !== null && channelId === panelChannelId;
	if ((scope === 'musicCommands' && isPanel) || resolveChannelToggle(toggle, channelId)) return { allowed: true };

	const label = SCOPE_LABEL[scope];
	if (toggle.enabled) return { allowed: false, message: `이 채널에서는 ${label}를 쓸 수 없어요.` };
	const allowedIds = [...toggle.enabledChannelIds];
	if (scope === 'musicCommands' && panelChannelId && !allowedIds.includes(panelChannelId)) allowedIds.push(panelChannelId);
	if (allowedIds.length === 0) return { allowed: false, message: `${label}를 쓸 수 있는 채널이 없어요. 서버 관리자에게 알려 주세요.` };
	return { allowed: false, message: `${label}는 ${allowedIds.map((id) => `<#${id}>`).join(', ')} 채널에서만 쓸 수 있어요.` };
}
