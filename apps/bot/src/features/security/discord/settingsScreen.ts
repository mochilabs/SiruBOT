import { container } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import type { SecurityMessageKey, SecuritySettings } from '@sirubot/utils/security';
import {
	MessageFlags,
	type ButtonInteraction,
	type MenuActionItemInteraction,
	type ChannelSelectMenuInteraction,
	type ContainerBuilder,
	type ModalSubmitInteraction,
	type RoleSelectMenuInteraction,
	type StringSelectMenuInteraction
} from 'discord.js';
import { AppError } from '../../../lib/appError.ts';
import { getConfig } from '../../../lib/config.ts';
import { discordApiErrorText } from '../../../lib/discordErrorText.ts';
import { notice } from '../../../lib/notice.ts';
import { isModuleEnabled } from '../../../services/guildSettings/modules.ts';
import { SecurityPermissionError } from '../application/securityService.ts';
import type { SecurityPage } from './customIds.ts';
import { botPermissionView, securitySettingsView } from './views/securitySettings.ts';

type ScreenInteraction =
	| ButtonInteraction<'cached'>
	| MenuActionItemInteraction<'cached'>
	| ChannelSelectMenuInteraction<'cached'>
	| RoleSelectMenuInteraction<'cached'>
	| StringSelectMenuInteraction<'cached'>
	| ModalSubmitInteraction<'cached'>;

export interface SecurityChange {
	page: SecurityPage;
	messageKey?: SecurityMessageKey;
	picked?: { channelId: string | null; roleId: string | null };
	apply?: () => Promise<SecuritySettings>;
	done?: string;
}

/**
 * Makes the change, then redraws the page with what is saved now. The press is already deferred.
 * A failure comes as a new private message, so the page stays as it was, picks included.
 */
export async function showSecurity(interaction: ScreenInteraction, { page, messageKey, picked, apply, done }: SecurityChange): Promise<void> {
	const { guildId, guild } = interaction;
	let failure: ContainerBuilder | null = null;
	try {
		await apply?.();
	} catch (error) {
		failure = failureView(guildId, error);
	}
	const settings = await container.securityService.getSettings(guildId);
	const view = securitySettingsView(page, {
		guildId,
		settings,
		moduleOff: !(await isModuleEnabled(container.guildService, guildId, 'security')),
		trapExists: settings.trapChannelId !== null && guild.channels.cache.has(settings.trapChannelId),
		readsContent: getConfig().discord.messageContentIntent,
		feedback: failure ? undefined : done,
		messageKey,
		picked,
		turnstileMissing: page === 'gate' && (await container.turnstileState()) === 'missing'
	});
	await interaction.editReply({ components: [view], flags: [MessageFlags.IsComponentsV2], allowedMentions: { parse: [] } });
	if (!failure) return;
	await interaction.followUp({
		components: [failure],
		flags: [MessageFlags.IsComponentsV2, MessageFlags.Ephemeral],
		allowedMentions: { parse: [] }
	});
}

function failureView(guildId: string, error: unknown): ContainerBuilder {
	if (error instanceof SecurityPermissionError) return botPermissionView(error.status);
	if (error instanceof AppError) return notice(`${emoji('error')} ${error.message}`);
	container.logger.error(`[security] 설정 저장 실패 (guild ${guildId}): ${String(error)}`);
	const reason = discordApiErrorText(error, {
		permission: '시루 권한이 모자라요. 서버 설정에서 시루 역할의 권한을 확인해 주세요.',
		fallback: '저장하지 못했어요. 잠시 후 다시 시도해 주세요.'
	});
	return notice(`${emoji('error')} ${reason}`);
}
