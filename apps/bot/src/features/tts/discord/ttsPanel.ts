import { container } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import {
	MessageFlags,
	type ContainerBuilder,
	type ButtonInteraction,
	type MenuActionItemInteraction,
	type RepliableInteraction,
	type StringSelectMenuInteraction
} from 'discord.js';
import { AppError } from '../../../lib/appError.ts';
import { commandCode } from '../../../lib/commandMention.ts';
import { assertCanManageGuild, canManageGuild } from '../../../lib/manageGuild.ts';
import * as guildChatPolicy from '../../../services/guildSettings/chatPolicy.ts';
import { resolveChannelToggle } from '../../../services/guildSettings/types.ts';
import { SETTINGS_BACK_ID } from '../../music/index.ts';
import type { TtsUserPreset } from '../application/ttsUserSettings.ts';
import { ttsId, type TtsServerOrigin } from './customIds.ts';
import { normalizePanelLang, TTS_PANEL_DEFAULT_LANG, ttsPanelView, ttsServerView, type TtsAlert } from './views/ttsView.ts';

export type TtsUserPresetPatch = Partial<TtsUserPreset>;
type PanelComponent = ButtonInteraction<'cached'> | MenuActionItemInteraction<'cached'> | StringSelectMenuInteraction<'cached'>;

const V2 = { flags: [MessageFlags.IsComponentsV2] as const, allowedMentions: { parse: [] } };

async function buildTtsPanel(interaction: RepliableInteraction<'cached'>, lang: string): Promise<ContainerBuilder> {
	const { guildId, user, channelId } = interaction;
	const panelLang = normalizePanelLang(lang);
	const [preset, labVoices, voices, policy] = await Promise.all([
		container.ttsUserSettings.get(guildId, user.id),
		container.voiceLab.voices(user.id).catch(() => []),
		container.ttsService.listVoices({ lang: panelLang }),
		guildChatPolicy.getTtsSettings(container.guildService, guildId)
	]);
	return ttsPanelView({
		preset,
		voices: [...labVoices, ...voices],
		canMakeVoice: container.voiceLab.isEnabled(),
		serviceReady: container.ttsService.isEnabled(),
		lang: panelLang,
		channelActive: channelId !== null && resolveChannelToggle(policy, channelId),
		canManageServer: canManageGuild(interaction)
	});
}

/** `deferReply`나 `deferUpdate`를 마친 상호작용의 답장에 내 목소리 화면을 열어요. */
export async function openTtsPanel(interaction: RepliableInteraction<'cached'>, lang: string = TTS_PANEL_DEFAULT_LANG): Promise<void> {
	await interaction.editReply({ components: [await buildTtsPanel(interaction, lang)], ...V2 });
}

export async function applyTtsPanelUpdate(interaction: PanelComponent, patch: TtsUserPresetPatch | null, lang: string): Promise<void> {
	await interaction.deferUpdate();
	const saved = patch ? await container.ttsUserSettings.set(interaction.guildId, interaction.user.id, patch) : true;
	if (!saved) throw new AppError('conflict', `${emoji('error')} 설정을 저장하지 못했어요. 잠시 후 다시 시도해 주세요.`, { ephemeral: true });
	await openTtsPanel(interaction, lang);
}

/** `deferUpdate`를 마친 상호작용의 메시지를 서버 낭독 설정으로 바꿔요. */
export async function openTtsServerPanel(interaction: RepliableInteraction<'cached'>, from: TtsServerOrigin, feedback?: string): Promise<void> {
	assertCanManageGuild(interaction);
	const store = container.guildService;
	const { guildId } = interaction;
	const channelId = interaction.channelId ?? guildId;
	const [policy, join, leave, autoJoin] = await Promise.all([
		guildChatPolicy.getTtsSettings(store, guildId),
		guildChatPolicy.getTtsJoinAnnounce(store, guildId),
		guildChatPolicy.getTtsLeaveAnnounce(store, guildId),
		guildChatPolicy.getTtsAutoJoin(store, guildId)
	]);
	const view = ttsServerView({
		channelId,
		channelActive: resolveChannelToggle(policy, channelId),
		alerts: { join, leave, autoJoin },
		from,
		backId: from === 'settings' ? SETTINGS_BACK_ID : ttsId.encode('home'),
		feedback
	});
	await interaction.editReply({ components: [view], ...V2 });
}

function assertServiceReady(): void {
	if (container.ttsService.isEnabled()) return;
	throw new AppError('unavailable', `${emoji('error')} 지금은 음성을 만들 수 없어서 켜지 못했어요. 잠시 후 다시 시도해 주세요.`, {
		ephemeral: true
	});
}

export async function setTtsServerAlerts(interaction: PanelComponent, from: TtsServerOrigin, enabled: ReadonlySet<TtsAlert>): Promise<void> {
	assertCanManageGuild(interaction);
	if (enabled.size > 0) assertServiceReady();
	await interaction.deferUpdate();
	const store = container.guildService;
	const { guildId } = interaction;
	await guildChatPolicy.setTtsJoinAnnounce(store, guildId, enabled.has('join'));
	await guildChatPolicy.setTtsLeaveAnnounce(store, guildId, enabled.has('leave'));
	await guildChatPolicy.setTtsAutoJoin(store, guildId, enabled.has('autoJoin'));
	await openTtsServerPanel(interaction, from);
}

/** 이 채널 값만 바꿔요. 켤 때는 켠 사람의 낭독도 함께 켜서, 켰는데 안 읽는 일이 없게 해요. */
export async function toggleTtsChannel(interaction: PanelComponent, from: TtsServerOrigin): Promise<void> {
	assertCanManageGuild(interaction);
	const { guildId, channelId, user } = interaction;
	const enabled = !resolveChannelToggle(await guildChatPolicy.getTtsSettings(container.guildService, guildId), channelId);
	if (enabled) assertServiceReady();
	await interaction.deferUpdate();
	await guildChatPolicy.setChannelFeatureEnabled(container.guildService, guildId, 'tts', channelId, enabled);
	const saved = !enabled || (await container.ttsUserSettings.set(guildId, user.id, { enabled: true }));
	const feedback = !enabled
		? undefined
		: saved
			? `${emoji('success')} 내 채팅 읽어주기도 함께 켰어요. 다른 사람은 각자 ${commandCode('tts')}에서 켜야 읽어요.`
			: `${emoji('warning')} 내 채팅 읽어주기는 켜지 못했어요. ${commandCode('tts')}에서 직접 켜 주세요.`;
	await openTtsServerPanel(interaction, from, feedback);
}
