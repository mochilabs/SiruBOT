import { ApplyOptions } from '@sapphire/decorators';
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import {
	SECURITY_MESSAGE_KEYS,
	SECURITY_MESSAGES,
	SPAM_ACTIONS,
	SPAM_LEVELS,
	TRAP_ACTIONS,
	VERIFY_METHODS,
	VERIFY_MIN_DAYS
} from '@sirubot/utils/security';
import type {
	ButtonInteraction,
	MenuActionItemInteraction,
	ChannelSelectMenuInteraction,
	RoleSelectMenuInteraction,
	StringSelectMenuInteraction
} from 'discord.js';
import { assertCanManageGuild } from '../../../../lib/manageGuild.ts';
import { settingsPageOf } from '../../../music/index.ts';
import { securitySettingsId } from '../customIds.ts';
import { showSecurity, type SecurityChange } from '../settingsScreen.ts';
import { messageModal, trapPickView } from '../views/securitySettings.ts';

type AnyInteraction =
	ButtonInteraction | MenuActionItemInteraction | ChannelSelectMenuInteraction | RoleSelectMenuInteraction | StringSelectMenuInteraction;
type SettingsInteraction =
	| ButtonInteraction<'cached'>
	| MenuActionItemInteraction<'cached'>
	| RoleSelectMenuInteraction<'cached'>
	| ChannelSelectMenuInteraction<'cached'>
	| StringSelectMenuInteraction<'cached'>;
type Step = NonNullable<ReturnType<typeof securitySettingsId.decode>>;

const pick = <const V extends readonly string[]>(values: V, value: string | undefined): V[number] | undefined =>
	values.find((item) => item === value);

@ApplyOptions<InteractionHandler.Options>({ interactionHandlerType: InteractionHandlerTypes.MessageComponent })
export class SecuritySettingsHandler extends InteractionHandler {
	public override parse(interaction: AnyInteraction) {
		if (!interaction.inCachedGuild()) return this.none();
		if (interaction.isStringSelectMenu() && settingsPageOf(interaction.customId, interaction.values) === 'security') {
			return this.some<Step>({ action: 'page', page: 'home' });
		}
		const id = securitySettingsId.decode(interaction.customId);
		return id && id.action !== 'messageForm' ? this.some<Step>(id) : this.none();
	}

	public override async run(interaction: SettingsInteraction, step: Step) {
		assertCanManageGuild(interaction);
		const { securityService } = this.container;
		if (step.action === 'messageEdit') {
			await interaction.showModal(messageModal(step.key, await securityService.getSettings(interaction.guildId)));
			return;
		}
		await interaction.deferUpdate();
		if (step.action === 'trapPick') {
			const settings = await securityService.getSettings(interaction.guildId);
			await interaction.editReply({ components: [trapPickView(this.value(interaction)!, settings)] });
			return;
		}
		await showSecurity(interaction, this.change(interaction, step));
	}

	private value(interaction: SettingsInteraction): string | undefined {
		return 'values' in interaction ? interaction.values[0] : undefined;
	}

	private change(interaction: SettingsInteraction, step: Step): SecurityChange {
		const { securityService } = this.container;
		const { guildId } = interaction;
		const value = this.value(interaction);
		switch (step.action) {
			case 'page':
				return { page: step.page };
			case 'alertChannel':
				return { page: 'home', apply: () => securityService.update(guildId, { alertChannelId: value ?? null }) };
			case 'gateChannel':
				return this.gateChange(guildId, value ?? null, step.roleId);
			case 'gateRole':
				return this.gateChange(guildId, step.channelId, value ?? null);
			case 'gatePost':
				return {
					page: 'gate',
					picked: step,
					apply: () => securityService.setGate(guildId, step.channelId, step.roleId),
					done: `${emoji('success')} 새 멤버 인증을 켰어요.`
				};
			case 'gateRepost':
				return { page: 'gate', apply: () => securityService.repostGate(guildId), done: `${emoji('success')} 안내를 새로 올렸어요.` };
			case 'gateMethod':
				return { page: 'gate', apply: () => securityService.update(guildId, { gateMethod: pick(VERIFY_METHODS, value) }) };
			case 'gateMinDays':
				return {
					page: 'gate',
					apply: () => securityService.update(guildId, { gateMinDays: VERIFY_MIN_DAYS.find((days) => String(days) === value) })
				};
			case 'gateDisable':
				return { page: 'gate', apply: () => securityService.disableGate(guildId), done: `${emoji('success')} 새 멤버 인증을 껐어요.` };
			case 'spamLevel':
				return { page: 'spam', apply: () => securityService.update(guildId, { spamLevel: pick(SPAM_LEVELS, value) }) };
			case 'spamAction':
				return { page: 'spam', apply: () => securityService.update(guildId, { spamAction: pick(SPAM_ACTIONS, value) }) };
			case 'invite':
				return { page: 'spam', apply: () => securityService.update(guildId, { inviteFilter: step.on === 'on' }) };
			case 'trapCreate':
				return { page: 'trap', apply: () => securityService.setTrap(guildId, null), done: `${emoji('success')} 함정 채널을 만들었어요.` };
			case 'trapUse':
				return { page: 'trap', apply: () => securityService.setTrap(guildId, step.channelId), done: `${emoji('success')} 허니팟을 켰어요.` };
			case 'trapAction':
				return { page: 'trap', apply: () => securityService.update(guildId, { trapAction: pick(TRAP_ACTIONS, value) }) };
			case 'trapRepost':
				return { page: 'trap', apply: () => securityService.repostWarning(guildId), done: `${emoji('success')} 경고를 새로 올렸어요.` };
			case 'trapDisable':
				return { page: 'trap', apply: () => securityService.disableTrap(guildId), done: `${emoji('success')} 허니팟을 껐어요.` };
			case 'message':
				return { page: 'messages', messageKey: pick(SECURITY_MESSAGE_KEYS, value) };
			case 'messageReset':
				return {
					page: 'messages',
					messageKey: step.key,
					apply: () => securityService.update(guildId, { messages: { [step.key]: null } }),
					done: `${emoji('success')} ${SECURITY_MESSAGES[step.key].label}, 기본 글로 되돌렸어요.`
				};
			default:
				return { page: 'home' };
		}
	}

	/** While verification is off a pick is only shown; while it is on, it moves the message or changes the role at once. */
	private gateChange(guildId: string, channelId: string | null, roleId: string | null): SecurityChange {
		const { securityService } = this.container;
		return {
			page: 'gate',
			picked: { channelId, roleId },
			apply: async () => {
				const current = await securityService.getSettings(guildId);
				return current.gateChannelId && channelId && roleId ? securityService.setGate(guildId, channelId, roleId) : current;
			}
		};
	}
}
