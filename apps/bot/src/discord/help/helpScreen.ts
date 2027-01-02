import { container } from '@sapphire/framework';
import { gatedModuleForCommand } from '@sirubot/utils/modules';
import { MessageFlags, PermissionFlagsBits, type RepliableInteraction } from 'discord.js';
import { getChatConfig } from '../../features/ai-chat/index.ts';
import { getAiSettings } from '../../services/guildSettings/chatPolicy.ts';
import { getDisabledModules } from '../../services/guildSettings/modules.ts';
import { resolveChannelToggle } from '../../services/guildSettings/types.ts';
import { fetchCommandIndex } from '../utils/commandMentions.ts';
import { helpView } from '../views/help.ts';
import { parseHelpPage, type HelpContext } from './helpCatalog.ts';

function hasBackend(commandName: string): boolean {
	const name = commandName.toLowerCase();
	if (name === 'tts' || name === 'say' || name === 'read aloud') return container.ttsService.isEnabled();
	if (name === 'chart') return container.crawler.isEnabled();
	return name !== 'emojimaker' || container.emojiMaker.isEnabled();
}

async function availableCommands(guildId: string | null): Promise<Set<string>> {
	const disabled = new Set<string>(guildId ? await getDisabledModules(container.guildService, guildId) : []);
	return new Set(
		[...container.stores.get('commands').keys()].filter((name) => !disabled.has(gatedModuleForCommand(name) ?? '') && hasBackend(name))
	);
}

async function answersMentions({ guildId, channelId }: RepliableInteraction): Promise<boolean> {
	if (!guildId || !channelId || getChatConfig() === null) return false;
	const [disabled, policy] = await Promise.all([
		getDisabledModules(container.guildService, guildId),
		getAiSettings(container.guildService, guildId)
	]);
	return !disabled.includes('ai') && resolveChannelToggle(policy, channelId);
}

async function buildHelpContext(interaction: RepliableInteraction): Promise<HelpContext> {
	const { guildId } = interaction;
	const [index, available, mentions] = await Promise.all([fetchCommandIndex(guildId), availableCommands(guildId), answersMentions(interaction)]);
	return {
		index,
		available,
		guildId,
		canManageGuild: interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild) ?? false,
		answersMentions: mentions
	};
}

/** `deferReply({ Ephemeral })`나 `deferUpdate`를 마친 상호작용의 답장에 도움말을 띄워요. */
export async function showHelp(interaction: RepliableInteraction, page?: string): Promise<void> {
	const ctx = await buildHelpContext(interaction);
	await container.screenTurns.edit(interaction, {
		components: [helpView(parseHelpPage(page, ctx), ctx)],
		flags: [MessageFlags.IsComponentsV2],
		allowedMentions: { parse: [] }
	});
}

/** 새 답장으로 도움말을 열어요. 연 사람만 봐요. */
export async function openHelp(interaction: RepliableInteraction): Promise<void> {
	await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
	await showHelp(interaction);
}
