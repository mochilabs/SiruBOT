import { container } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import type { SecurityMessageKey, SecuritySettings } from '@sirubot/utils/security';
import {
	MessageFlags,
	type ButtonInteraction,
	type ChannelSelectMenuInteraction,
	type ModalSubmitInteraction,
	type RoleSelectMenuInteraction,
	type StringSelectMenuInteraction
} from 'discord.js';
import { AppError } from '../../../lib/appError.ts';
import { getConfig } from '../../../lib/config.ts';
import { discordApiErrorText } from '../../../lib/discordErrorText.ts';
import { SecurityPermissionError } from '../application/securityService.ts';
import type { SecurityPage } from './customIds.ts';
import { botPermissionView, securitySettingsView } from './views/securitySettings.ts';

type ScreenInteraction =
	| ButtonInteraction<'cached'>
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

/** Makes the change, then redraws the page with what is saved now. The press is already deferred. */
export async function showSecurity(interaction: ScreenInteraction, { page, messageKey, picked, apply, done }: SecurityChange): Promise<void> {
	const { guildId, guild } = interaction;
	const show = (view: ReturnType<typeof securitySettingsView>) =>
		interaction.editReply({ components: [view], flags: [MessageFlags.IsComponentsV2], allowedMentions: { parse: [] } });

	let feedback = done;
	let failed = false;
	try {
		await apply?.();
	} catch (error) {
		failed = true;
		if (error instanceof SecurityPermissionError) return void (await show(botPermissionView(error.status, page)));
		if (!(error instanceof AppError)) container.logger.error(`[security] 설정 저장 실패 (guild ${guildId}): ${String(error)}`);
		const reason =
			error instanceof AppError
				? error.message
				: discordApiErrorText(error, {
						permission: '시루봇 권한이 모자라요. 서버 설정에서 봇 역할 권한을 확인해 주세요.',
						fallback: '저장하지 못했어요. 잠시 후 다시 시도해 주세요.'
					});
		feedback = `${emoji('error')} ${reason}`;
	}
	const settings = await container.securityService.getSettings(guildId);
	await show(
		securitySettingsView(page, {
			guildId,
			settings,
			trapExists: settings.trapChannelId !== null && guild.channels.cache.has(settings.trapChannelId),
			readsContent: getConfig().discord.messageContentIntent,
			feedback,
			messageKey,
			picked: failed ? undefined : picked,
			turnstileMissing: page === 'gate' && (await container.turnstileState()) === 'missing'
		})
	);
}
