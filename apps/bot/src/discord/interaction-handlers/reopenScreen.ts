import { ApplyOptions } from '@sapphire/decorators';
import { InteractionHandler, InteractionHandlerTypes, container } from '@sapphire/framework';
import { MessageFlags, type ButtonInteraction } from 'discord.js';
import { showGiveawayList } from '../../features/giveaway/index.ts';
import { openPlaylistPanel, reopenRecommendations } from '../../features/music/index.ts';
import { showAnnounceList } from '../../features/scheduled-messages/index.ts';
import { openTtsDictionaryPanel, openTtsPanel, openTtsVoiceManagePanel } from '../../features/tts/index.ts';
import { showAiMemoryPanel, showPrivacyPanel } from '../../features/user-data/index.ts';
import { assertCanManageGuild } from '../../lib/manageGuild.ts';
import { gateNamespace } from '../../lib/moduleGate.ts';
import { notice } from '../../lib/notice.ts';
import { reopenId, type ReopenableScreen } from '../../lib/screenIds.ts';
import { isModuleEnabled } from '../../services/guildSettings/modules.ts';

/** `namespace`는 이 화면의 버튼이 쓰는 네임스페이스예요. 그 모듈이 꺼져 있으면 다시 열지 않아요. */
type ReopenEntry = { namespace: string } & (
	| { dm: true; open: (interaction: ButtonInteraction) => Promise<void> }
	| { dm?: never; manageGuild?: true; open: (interaction: ButtonInteraction<'cached'>) => Promise<void> }
);

const SCREENS: Record<ReopenableScreen, ReopenEntry> = {
	tts: { namespace: 'tts', open: (interaction) => openTtsPanel(interaction) },
	'tts-dictionary': { namespace: 'tts-dictionary', open: openTtsDictionaryPanel },
	'tts-voices': { namespace: 'tts-voice', open: openTtsVoiceManagePanel },
	giveaway: { namespace: 'giveaway-manage', manageGuild: true, open: (interaction) => showGiveawayList(interaction) },
	announce: { namespace: 'announce-list', manageGuild: true, open: (interaction) => showAnnounceList(interaction) },
	library: { namespace: 'library', open: openPlaylistPanel },
	recommend: { namespace: 'recommend', open: reopenRecommendations },
	privacy: { namespace: 'privacy', dm: true, open: showPrivacyPanel },
	'ai-memory': {
		namespace: 'ai-memory',
		dm: true,
		open: (interaction) => showAiMemoryPanel(interaction, { memory: container.aiMemoryService, logger: container.logger })
	}
};

@ApplyOptions<InteractionHandler.Options>({ interactionHandlerType: InteractionHandlerTypes.Button })
export class ReopenScreenHandler extends InteractionHandler {
	/** 여는 동안 버튼이 남아 있어서, 또 누르면 한 메시지를 세션 둘이 맡게 돼요. */
	private readonly opening = new Set<string>();

	public override parse(interaction: ButtonInteraction) {
		const id = reopenId.decode(interaction.customId);
		if (!id || (!SCREENS[id.screen].dm && !interaction.inCachedGuild())) return this.none();
		return this.some(id.screen);
	}

	public override async run(interaction: ButtonInteraction, screen: ReopenableScreen) {
		const entry = SCREENS[screen];
		if (entry.dm) return this.reopen(interaction, entry.namespace, () => entry.open(interaction));
		if (!interaction.inCachedGuild()) return;
		if (entry.manageGuild) assertCanManageGuild(interaction);
		return this.reopen(interaction, entry.namespace, () => entry.open(interaction));
	}

	private async reopen(interaction: ButtonInteraction, namespace: string, open: () => Promise<void>): Promise<void> {
		const gate = await gateNamespace(namespace, (moduleId) => isModuleEnabled(this.container.guildService, interaction.guildId, moduleId));
		if (!gate.allowed) {
			await interaction.reply({ components: [notice(gate.message)], flags: [MessageFlags.Ephemeral, MessageFlags.IsComponentsV2] });
			return;
		}
		await interaction.deferUpdate();
		const messageId = interaction.message.id;
		if (this.opening.has(messageId)) return;
		this.opening.add(messageId);
		try {
			await open();
		} finally {
			this.opening.delete(messageId);
		}
	}
}
