import { ApplyOptions } from '@sapphire/decorators';
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import {
	MessageFlags,
	type ButtonInteraction,
	type MenuActionItemInteraction,
	type ChannelSelectMenuInteraction,
	type ContainerBuilder,
	type StringSelectMenuInteraction
} from 'discord.js';
import { AppError } from '../../../../lib/appError.ts';
import { confirmInFollowUp } from '../../../../lib/confirmation.ts';
import { josa } from '../../../../lib/josa.ts';
import { assertCanManageGuild } from '../../../../lib/manageGuild.ts';
import { notice } from '../../../../lib/notice.ts';
import { settingsPageOf } from '../../../music/index.ts';
import { rolePanelManageId } from '../customIds.ts';
import { rolePanelDetailView, rolePanelListView, type ManagedPanel } from '../views/rolePanelManage.ts';

type ManageInteraction =
	| ButtonInteraction<'cached'>
	| MenuActionItemInteraction<'cached'>
	| StringSelectMenuInteraction<'cached'>
	| ChannelSelectMenuInteraction<'cached'>;
type ParsedId = NonNullable<ReturnType<typeof rolePanelManageId.decode>>;

@ApplyOptions<InteractionHandler.Options>({ interactionHandlerType: InteractionHandlerTypes.MessageComponent })
export class RolePanelManageHandler extends InteractionHandler {
	public override parse(interaction: ButtonInteraction | MenuActionItemInteraction | StringSelectMenuInteraction | ChannelSelectMenuInteraction) {
		if (!interaction.inCachedGuild()) return this.none();
		if (interaction.isStringSelectMenu() && settingsPageOf(interaction.customId, interaction.values) === 'rolePanels') {
			return this.some<ParsedId>({ action: 'list' });
		}
		const id = rolePanelManageId.decode(interaction.customId);
		return id ? this.some(id) : this.none();
	}

	public override async run(interaction: ManageInteraction, id: ParsedId) {
		assertCanManageGuild(interaction);
		await interaction.deferUpdate();
		if (id.action === 'list') return this.showList(interaction);

		const panelId = id.action === 'select' ? (interaction as StringSelectMenuInteraction<'cached'>).values[0]! : id.panelId;
		const panel = await this.container.rolePanelService.getPanel(panelId, interaction.guildId);
		if (!panel) return this.showList(interaction, `${emoji('info')} 이미 지운 역할 패널이에요.`);

		switch (id.action) {
			case 'select':
				return this.showDetail(interaction, panel, interaction.channelId);
			case 'channel':
				return this.showDetail(interaction, panel, (interaction as ChannelSelectMenuInteraction<'cached'>).values[0]!);
			case 'post':
				return this.post(interaction, panel, id.channelId);
			case 'delete':
				return this.remove(interaction, panel);
		}
	}

	private async show(interaction: ManageInteraction, view: ContainerBuilder): Promise<void> {
		await interaction.editReply({ components: [view], flags: [MessageFlags.IsComponentsV2], allowedMentions: { parse: [] } });
	}

	private async showDetail(interaction: ManageInteraction, panel: ManagedPanel, targetChannelId: string, feedback?: string): Promise<void> {
		await this.show(interaction, rolePanelDetailView({ panel, targetChannelId, currentChannelId: interaction.channelId, feedback }));
	}

	private async showList(interaction: ManageInteraction, feedback?: string): Promise<void> {
		const panels = await this.container.rolePanelService.getPanels(interaction.guildId);
		await this.show(interaction, rolePanelListView(interaction.guildId, panels, feedback));
	}

	private async publish(interaction: ManageInteraction, panel: ManagedPanel, channelId: string): Promise<string> {
		try {
			// 채널 종류 확인과 이전 메시지 정리는 서비스가 해요. 대시보드에서 올릴 때와 같아요.
			await this.container.rolePanelService.publishPanel(interaction.guild, panel.id, channelId);
			return `${emoji('success')} <#${channelId}>에 역할 패널을 올렸어요.`;
		} catch (error) {
			if (error instanceof AppError) return `${emoji('error')} ${error.message}`;
			this.container.logger.error(`[role-panel] post failed for ${panel.id} (guild ${interaction.guildId}): ${error}`);
			return `${emoji('error')} 패널을 올리지 못했어요. 시루가 그 채널에 메시지를 보낼 수 있는지 확인해 주세요.`;
		}
	}

	private async post(interaction: ManageInteraction, panel: ManagedPanel, channelId: string): Promise<void> {
		let feedback: string | undefined;
		if (panel.messageId && panel.channelId && panel.channelId !== channelId) {
			const answer = await confirmInFollowUp(interaction, {
				title: `역할 패널을 <#${channelId}> 채널로 옮길까요?`,
				body: `"${panel.name}" 패널은 지금 <#${panel.channelId}>에 있어요. <#${channelId}>에 올리면 <#${panel.channelId}>의 메시지는 지워져요.`,
				confirmLabel: '옮기기',
				confirmStyle: 'primary'
			});
			if (!answer.confirmed) return;
			await answer.finish(notice(await this.publish(interaction, panel, channelId)));
		} else {
			feedback = await this.publish(interaction, panel, channelId);
		}
		const updated = await this.container.rolePanelService.getPanel(panel.id, interaction.guildId);
		await this.showDetail(interaction, updated ?? panel, channelId, feedback);
	}

	private async remove(interaction: ManageInteraction, panel: ManagedPanel): Promise<void> {
		const answer = await confirmInFollowUp(interaction, {
			title: '역할 패널을 지울까요?',
			body: `${panel.channelId ? `<#${panel.channelId}>에 올린 메시지도 함께 지워져요.\n` : ''}"${panel.name}" 패널의 역할 ${panel.buttons.length}개 설정이 사라지고, 대시보드에서도 없어져요. 되돌릴 수 없어요.`,
			confirmLabel: '지우기'
		});
		if (!answer.confirmed) return;
		try {
			await this.container.rolePanelService.deletePanel(interaction.guild, panel.id);
			await answer.finish(notice(`${emoji('trash')} 역할 패널 "${panel.name}"${josa(panel.name, '을/를')} 지웠어요.`));
		} catch (error) {
			this.container.logger.error(`[role-panel] delete failed for ${panel.id} (guild ${interaction.guildId}): ${error}`);
			await answer.finish(notice(`${emoji('error')} 역할 패널을 지우지 못했어요. 잠시 후 다시 시도해 주세요.`));
		}
		await this.showList(interaction);
	}
}
