import { emoji } from '@sirubot/utils';
import { MessageFlags, type ContainerBuilder, type MessageComponentInteraction } from 'discord.js';
import { notice } from '../../../lib/notice.ts';
import type { GuildService } from '../../../services/guildService.ts';
import * as guildChatPolicy from '../../../services/guildSettings/chatPolicy.ts';
import { resolveChannelToggle } from '../../../services/guildSettings/types.ts';
import type { TtsService } from '../application/ttsService.ts';
import type { TtsUserPreset, TtsUserSettingsService } from '../application/ttsUserSettings.ts';
import { normalizePanelLang, TTS_PANEL_DEFAULT_LANG, ttsPanelView } from './views/ttsView.ts';

export interface TtsPanelDeps {
	ttsUserSettings: TtsUserSettingsService;
	ttsService: TtsService;
	guildService: GuildService;
}

export type TtsUserPresetPatch = Partial<Omit<TtsUserPreset, 'enabled'>> & { enabled?: boolean };

export async function buildTtsPanel(
	deps: TtsPanelDeps,
	guildId: string,
	userId: string,
	channelId: string | null,
	lang: string = TTS_PANEL_DEFAULT_LANG
): Promise<ContainerBuilder> {
	const panelLang = normalizePanelLang(lang);
	const [preset, voices, policy] = await Promise.all([
		deps.ttsUserSettings.get(guildId, userId),
		deps.ttsService.listVoices({ lang: panelLang, userId }),
		guildChatPolicy.getTtsSettings(deps.guildService, guildId)
	]);
	const channelActive = channelId !== null && resolveChannelToggle(policy, channelId);
	return ttsPanelView({ preset, voices, serviceReady: deps.ttsService.isEnabled(), lang: panelLang, channelActive });
}

export async function applyTtsPanelUpdate(
	deps: TtsPanelDeps,
	interaction: MessageComponentInteraction<'cached'>,
	patch: TtsUserPresetPatch | null,
	lang: string
): Promise<void> {
	const { guildId, user } = interaction;
	await interaction.deferUpdate();
	const ok = patch ? await deps.ttsUserSettings.set(guildId, user.id, patch) : true;
	if (!ok) {
		await interaction.followUp({
			flags: [MessageFlags.IsComponentsV2, MessageFlags.Ephemeral],
			components: [notice(`${emoji('error')} 설정을 저장하지 못했어요. 잠시 후 다시 시도해 주세요.`)]
		});
		return;
	}
	await interaction.editReply({
		components: [await buildTtsPanel(deps, guildId, user.id, interaction.channelId, lang)],
		flags: [MessageFlags.IsComponentsV2],
		allowedMentions: { parse: [] }
	});
}
