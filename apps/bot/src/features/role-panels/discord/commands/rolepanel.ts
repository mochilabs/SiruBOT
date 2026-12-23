import { ApplyOptions } from '@sapphire/decorators';
import { UserError } from '@sapphire/framework';
import { Subcommand } from '@sapphire/plugin-subcommands';
import {
	ActionRowBuilder,
	ApplicationIntegrationType,
	AutocompleteInteraction,
	ButtonBuilder,
	ButtonStyle,
	ChatInputCommandInteraction,
	ComponentType,
	MessageFlags,
	PermissionFlagsBits,
	StringSelectMenuBuilder,
	type ButtonInteraction,
	type StringSelectMenuInteraction
} from 'discord.js';
import { emoji } from '@sirubot/utils';
import { AppError } from '../../../../lib/appError.ts';
import { createComponentSession } from '../../../../lib/componentSession.ts';
import { confirmAction, confirmInFollowUp } from '../../../../lib/confirmation.ts';
import { notice } from '../../../../lib/notice.ts';
import { truncateText } from '../../../../lib/text.ts';
import { respondRolePanelNames } from '../autocomplete.ts';
import { rolePanelManageId } from '../customIds.ts';
import { josa } from '../../../../lib/josa.ts';

@ApplyOptions<Subcommand.Options>({
	enabled: true,
	name: 'rolepanel',
	description: '역할 패널을 관리해요.',
	fullCategory: ['일반'],
	subcommands: [
		{ name: 'post', chatInputRun: 'chatInputPost' },
		{ name: 'list', chatInputRun: 'chatInputList' },
		{ name: 'delete', chatInputRun: 'chatInputDelete' }
	]
})
export class RolePanelCommand extends Subcommand {
	public override registerApplicationCommands(registry: Subcommand.Registry) {
		registry.registerChatInputCommand((builder) => {
			builder
				.setName('rolepanel')
				.setNameLocalizations({ ko: '역할패널' })
				.setDescription('Manage role panels.')
				.setDescriptionLocalizations({ ko: '역할 패널을 관리해요.' })
				.setIntegrationTypes([ApplicationIntegrationType.GuildInstall])
				.setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
				.addSubcommand((sub) =>
					sub
						.setName('post')
						.setNameLocalizations({ ko: '게시' })
						.setDescription('Post a role panel to a channel.')
						.setDescriptionLocalizations({ ko: '지정한 채널에 역할 패널을 게시해요.' })
						.addStringOption((opt) =>
							opt
								.setName('panel')
								.setNameLocalizations({ ko: '패널' })
								.setDescription('Role panel to post.')
								.setDescriptionLocalizations({ ko: '게시할 역할 패널' })
								.setRequired(true)
								.setAutocomplete(true)
						)
						.addChannelOption((opt) =>
							opt
								.setName('channel')
								.setNameLocalizations({ ko: '채널' })
								.setDescription('Text channel to post the panel in.')
								.setDescriptionLocalizations({ ko: '패널을 전송할 텍스트 채널' })
								.setRequired(false)
						)
				)
				.addSubcommand((sub) =>
					sub
						.setName('list')
						.setNameLocalizations({ ko: '목록' })
						.setDescription('List role panels in this server.')
						.setDescriptionLocalizations({ ko: '이 서버의 역할 패널 목록을 보여줘요.' })
				)
				.addSubcommand((sub) =>
					sub
						.setName('delete')
						.setNameLocalizations({ ko: '삭제' })
						.setDescription('Delete a role panel.')
						.setDescriptionLocalizations({ ko: '역할 패널을 삭제해요.' })
						.addStringOption((opt) =>
							opt
								.setName('panel')
								.setNameLocalizations({ ko: '패널' })
								.setDescription('Role panel to delete.')
								.setDescriptionLocalizations({ ko: '삭제할 역할 패널' })
								.setRequired(true)
								.setAutocomplete(true)
						)
				);
		});
	}

	public override async autocompleteRun(interaction: AutocompleteInteraction) {
		await respondRolePanelNames(interaction);
	}

	private checkManagePermission(interaction: ChatInputCommandInteraction<'cached'>) {
		if (!interaction.member.permissions.has(PermissionFlagsBits.ManageGuild)) {
			throw new UserError({
				identifier: 'rolepanel_no_permission',
				message: `${emoji('error')} 이 명령어를 실행하려면 서버 관리(Manage Server) 권한이 필요해요.`,
				context: { ephemeral: true }
			});
		}
	}

	/**
	 * /rolepanel post — 역할 패널 게시. 기존 게시 메시지가 있으면 삭제 후 새로 게시해요.
	 */
	public async chatInputPost(interaction: ChatInputCommandInteraction<'cached'>) {
		this.checkManagePermission(interaction);

		const panelId = interaction.options.getString('panel', true);
		const targetChannel = interaction.options.getChannel('channel') ?? interaction.channel;

		await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });

		const existing = await this.container.rolePanelService.getPanel(panelId, interaction.guildId);
		const movesChannel = Boolean(existing?.messageId && existing.channelId && targetChannel && existing.channelId !== targetChannel.id);
		if (movesChannel && existing) {
			const confirmedMove = await confirmAction(
				interaction,
				'역할 패널을 다른 채널로 옮길까요?',
				`"${existing.name}" 패널이 <#${existing.channelId}>에 게시되어 있어요. <#${targetChannel?.id}>에 새로 게시하면 기존 메시지는 삭제돼요.`
			);
			if (!confirmedMove) return;
		}

		try {
			// 길드 소유 검증·채널 타입 검증·이전 메시지 정리는 서비스가 한곳에서 해요 (대시보드 게시와 동일).
			const posted = await this.container.rolePanelService.publishPanel(interaction.guild, panelId, targetChannel?.id);
			await interaction.editReply({
				components: [notice(`${emoji('success')} <#${posted?.channelId}> 채널에 역할 패널을 게시했어요.`)],
				flags: [MessageFlags.IsComponentsV2]
			});
		} catch (error) {
			if (error instanceof AppError) {
				throw new UserError({
					identifier: 'rolepanel_post_rejected',
					message: `${emoji('error')} ${error.message}`,
					context: { ephemeral: true }
				});
			}
			this.container.logger.error(`[rolepanel] Failed to post panel ${panelId} in guild ${interaction.guildId}: ${error}`);
			throw new UserError({
				identifier: 'rolepanel_post_failed',
				message: `${emoji('error')} 패널을 전송하지 못했어요. 채널 권한(메시지 전송)을 확인해 주세요.`,
				context: { ephemeral: true }
			});
		}
	}

	/**
	 * /rolepanel list — 이 서버의 역할 패널 목록 관리 화면.
	 */
	public async chatInputList(interaction: ChatInputCommandInteraction<'cached'>) {
		this.checkManagePermission(interaction);

		await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });

		const V2 = [MessageFlags.IsComponentsV2] as MessageFlags.IsComponentsV2[];
		const SELECT_ID = rolePanelManageId.encode('select');
		const POST_ID = rolePanelManageId.encode('post');
		const DELETE_ID = rolePanelManageId.encode('delete');
		const load = () => this.container.rolePanelService.getPanels(interaction.guildId);

		let panels = await load();
		let selectedId: string | null = panels[0]?.id ?? null;

		const render = (banner?: string) => {
			const selected = panels.find((panel) => panel.id === selectedId) ?? null;
			const lines = [
				`### ${emoji('info')} 역할 패널 (${panels.length})`,
				panels.length === 0
					? '아직 역할 패널이 없어요. 대시보드에서 만들어 주세요.'
					: panels
							.map((panel) => {
								const location = panel.channelId ? `<#${panel.channelId}>` : '미게시';
								return `- **${panel.name}** · 역할 ${panel.buttons.length}개 · ${location} · 총 ${panel.clickCount}회 클릭`;
							})
							.join('\n')
			];
			if (banner) lines.unshift(banner, '');
			const view = notice(lines.join('\n'));
			if (panels.length > 0) {
				view.addActionRowComponents(
					new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
						new StringSelectMenuBuilder()
							.setCustomId(SELECT_ID)
							.setPlaceholder('관리할 역할 패널을 골라요')
							.addOptions(
								panels.slice(0, 25).map((panel) => ({
									label: truncateText(panel.name, 100),
									description: truncateText(`역할 ${panel.buttons.length}개 · ${panel.channelId ? '게시됨' : '미게시'}`, 100),
									value: panel.id,
									default: panel.id === selected?.id
								}))
							)
					)
				);
				view.addActionRowComponents(
					new ActionRowBuilder<ButtonBuilder>().addComponents(
						new ButtonBuilder().setCustomId(POST_ID).setLabel('이 채널에 게시').setStyle(ButtonStyle.Primary).setDisabled(!selected),
						new ButtonBuilder().setCustomId(DELETE_ID).setLabel('삭제').setStyle(ButtonStyle.Danger).setDisabled(!selected)
					)
				);
			}
			return view;
		};

		const message = await interaction.editReply({ components: [render()], flags: V2, allowedMentions: { parse: [] } });
		if (panels.length === 0) return;

		const refresh = async (banner?: string) => {
			panels = await load();
			if (!panels.some((panel) => panel.id === selectedId)) selectedId = panels[0]?.id ?? null;
			await interaction.editReply({ components: [render(banner)], flags: V2, allowedMentions: { parse: [] } });
		};

		createComponentSession<ButtonInteraction | StringSelectMenuInteraction>(message, {
			owner: { userId: interaction.user.id },
			time: 10 * 60_000,
			idle: 3 * 60_000,
			onCollect: async (component) => {
				if (component.componentType === ComponentType.StringSelect) {
					selectedId = component.values[0] ?? null;
					await component.update({ components: [render()], flags: V2, allowedMentions: { parse: [] } });
					return;
				}
				const target = panels.find((panel) => panel.id === selectedId);
				if (!target) {
					await component.deferUpdate();
					await refresh(`${emoji('error')} 선택한 역할 패널을 찾지 못했어요.`);
					return;
				}
				await component.deferUpdate();
				if (component.customId === POST_ID) {
					const movesChannel = Boolean(target.messageId && target.channelId && target.channelId !== interaction.channelId);
					if (movesChannel) {
						const answer = await confirmInFollowUp(component, {
							title: '역할 패널을 다른 채널로 옮길까요?',
							body: `"${target.name}" 패널이 <#${target.channelId}>에 게시되어 있어요. <#${interaction.channelId}>에 새로 게시하면 기존 메시지는 삭제돼요.`,
							confirmLabel: '옮겨서 게시'
						});
						if (!answer.confirmed) return;
						try {
							const posted = await this.container.rolePanelService.publishPanel(interaction.guild, target.id, interaction.channelId);
							await answer.finish(notice(`${emoji('success')} <#${posted?.channelId}> 채널에 역할 패널을 게시했어요.`));
							await refresh();
						} catch (error) {
							await answer.finish(
								notice(`${emoji('error')} ${error instanceof AppError ? error.message : '패널을 전송하지 못했어요.'}`)
							);
						}
						return;
					}
					try {
						const posted = await this.container.rolePanelService.publishPanel(interaction.guild, target.id, interaction.channelId);
						await refresh(`${emoji('success')} <#${posted?.channelId}> 채널에 역할 패널을 게시했어요.`);
					} catch (error) {
						await refresh(`${emoji('error')} ${error instanceof AppError ? error.message : '패널을 전송하지 못했어요.'}`);
					}
					return;
				}
				if (component.customId === DELETE_ID) {
					const answer = await confirmInFollowUp(component, {
						title: `역할 패널 "${target.name}"${josa(target.name, '을/를')} 삭제할까요?`,
						body: `${target.channelId ? `<#${target.channelId}>에 게시된 메시지도 함께 지워져요.\n` : ''}역할 ${target.buttons.length}개 설정이 사라지고, 대시보드의 같은 패널도 없어져요. 되돌릴 수 없어요.`,
						confirmLabel: '삭제',
						confirmStyle: 'danger'
					});
					if (!answer.confirmed) return;
					try {
						const deleted = await this.container.rolePanelService.deletePanel(interaction.guild, target.id);
						await answer.finish(
							notice(
								deleted
									? `${emoji('success')} 역할 패널 "${deleted.name}"${josa(deleted.name, '을/를')} 삭제했어요.`
									: `${emoji('error')} 역할 패널을 찾을 수 없어요.`
							)
						);
						await refresh();
					} catch {
						await answer.finish(notice(`${emoji('error')} 역할 패널을 삭제하지 못했어요.`));
					}
				}
			},
			onTimeout: async () => {
				await interaction
					.editReply({ components: [notice('이 화면은 시간이 지나 닫았어요. 다시 열려면 `/역할패널 목록`을 써 주세요.')], flags: V2 })
					.catch(() => undefined);
			},
			logger: this.container.logger
		});
	}

	/**
	 * /rolepanel delete — 역할 패널 삭제 (게시 메시지도 삭제해요).
	 */
	public async chatInputDelete(interaction: ChatInputCommandInteraction<'cached'>) {
		this.checkManagePermission(interaction);

		const panelId = interaction.options.getString('panel', true);

		await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });

		const target = await this.container.rolePanelService.getPanel(panelId, interaction.guildId);
		if (target) {
			const confirmedDelete = await confirmAction(
				interaction,
				`역할 패널 "${target.name}"${josa(target.name, '을/를')} 삭제할까요?`,
				`${target.channelId ? `<#${target.channelId}>에 게시된 메시지도 함께 지워져요.\n` : ''}역할 ${target.buttons.length}개 설정이 사라지고, 대시보드의 같은 패널도 없어져요. 되돌릴 수 없어요.`
			);
			if (!confirmedDelete) return;
		}

		try {
			// 이 길드 소유 패널만 삭제돼요 — 다른 길드의 panelId는 '찾을 수 없음'.
			const panel = await this.container.rolePanelService.deletePanel(interaction.guild, panelId);
			if (!panel) {
				throw new UserError({
					identifier: 'rolepanel_not_found',
					message: `${emoji('error')} 역할 패널을 찾을 수 없어요.`,
					context: { ephemeral: true }
				});
			}
			await interaction.editReply({
				components: [notice(`${emoji('success')} 역할 패널 "${panel.name}"${josa(panel.name, '을/를')} 삭제했어요.`)],
				flags: [MessageFlags.IsComponentsV2]
			});
		} catch (error) {
			if (error instanceof UserError) throw error;
			this.container.logger.error(`[rolepanel] Failed to delete panel ${panelId} in guild ${interaction.guildId}: ${error}`);
			throw new UserError({
				identifier: 'rolepanel_delete_failed',
				message: `${emoji('error')} 역할 패널을 삭제하지 못했어요.`,
				context: { ephemeral: true }
			});
		}
	}
}
