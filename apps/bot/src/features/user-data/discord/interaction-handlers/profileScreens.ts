import { ApplyOptions } from '@sapphire/decorators';
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { MessageFlags, type ButtonInteraction, type StringSelectMenuInteraction } from 'discord.js';
import { notice } from '../../../../lib/notice.ts';
import { PROFILE_STYLES, profileId } from '../../../../lib/screenIds.ts';
import { showPrivacyPanel } from '../privacyPanel.ts';
import { openProfileCard, sharedProfileCard, showProfileCard, showProfileManage } from '../profilePanel.ts';
import { sentView } from '../screenPayload.ts';
import { announceMessage, birthdayModal, introModal } from '../views/profile.ts';

type ScreenInteraction = ButtonInteraction | StringSelectMenuInteraction;
type ParsedId = NonNullable<ReturnType<typeof profileId.decode>>;

/** 내 정보를 바꾸는 버튼은 언제나 누른 사람의 것만 바꿔요. */
@ApplyOptions<InteractionHandler.Options>({ interactionHandlerType: InteractionHandlerTypes.MessageComponent })
export class ProfileScreensHandler extends InteractionHandler {
	public override parse(interaction: ScreenInteraction) {
		const id = profileId.decode(interaction.customId);
		return id ? this.some(id) : this.none();
	}

	public override async run(interaction: ScreenInteraction, id: ParsedId) {
		switch (id.action) {
			case 'open':
				return openProfileCard(interaction);
			case 'card':
				return this.redraw(interaction, async () => showProfileCard(interaction, await interaction.client.users.fetch(id.userId), id.style));
			case 'style': {
				const [picked] = (interaction as StringSelectMenuInteraction).values;
				const style = PROFILE_STYLES.find((name) => name === picked);
				return this.redraw(interaction, () => showProfileCard(interaction, interaction.user, style));
			}
			case 'share':
				await interaction.deferUpdate();
				return this.container.screenTurns.shareOnce(interaction, async () =>
					interaction.followUp(await sharedProfileCard(interaction, await interaction.client.users.fetch(id.userId), id.style))
				);
			case 'manage':
				await this.redraw(interaction, () => showProfileManage(interaction));
				return;
			case 'birthday': {
				const profile = await this.container.userProfile.getProfile(interaction.user.id);
				return interaction.showModal(birthdayModal(id.from, { month: profile?.birthMonth, day: profile?.birthDay }));
			}
			case 'intro':
				return interaction.showModal(introModal((await this.container.userProfile.getProfile(interaction.user.id))?.intro));
			case 'announce':
				return this.setAnnounce(interaction, id.next === 'on');
			case 'privacy':
				await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
				return showPrivacyPanel(interaction);
		}
	}

	private redraw<T>(interaction: ScreenInteraction, draw: () => Promise<T>): Promise<T> {
		return this.container.screenTurns.run(interaction, async () => {
			await interaction.deferUpdate();
			return draw();
		});
	}

	private async setAnnounce(interaction: ScreenInteraction, enabled: boolean): Promise<void> {
		const { guildId, user } = interaction;
		if (!guildId) return;
		const { birthday } = await this.redraw(interaction, async () => {
			await this.container.birthday.setOptIn(guildId, user.id, enabled);
			return showProfileManage(interaction);
		});
		await interaction.followUp({
			...sentView(notice(announceMessage(enabled, birthday !== null))),
			flags: [MessageFlags.Ephemeral, MessageFlags.IsComponentsV2]
		});
	}
}
