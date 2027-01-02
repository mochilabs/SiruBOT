import { MessageFlags, type ButtonInteraction } from 'discord.js';
import { openEmojiMaker } from '../../features/emoji-maker/index.ts';
import { openCheckin, openFortune, openGamePicker } from '../../features/games/index.ts';
import { showGiveawayList } from '../../features/giveaway/index.ts';
import { openPlayer, openPlaylists, openSettingsPanel, openSongSearch } from '../../features/music/index.ts';
import { showAnnounceList } from '../../features/scheduled-messages/index.ts';
import { openTtsPanel } from '../../features/tts/index.ts';
import { openProfileCard } from '../../features/user-data/index.ts';
import { assertCommandUsable } from '../../lib/commandChannelAccess.ts';
import { assertCanManageGuild } from '../../lib/manageGuild.ts';
import type { HelpTarget } from '../customIds.ts';
import { HELP_BUTTONS } from './helpCatalog.ts';

type Opener = (interaction: ButtonInteraction<'cached'>) => Promise<void>;

const inPrivateReply =
	(show: Opener): Opener =>
	async (interaction) => {
		await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
		await show(interaction);
	};

const forManagers =
	(open: Opener): Opener =>
	async (interaction) => {
		assertCanManageGuild(interaction);
		await open(interaction);
	};

const OPENERS: Record<HelpTarget, Opener> = {
	'song-search': openSongSearch,
	player: openPlayer,
	playlists: openPlaylists,
	voice: inPrivateReply((interaction) => openTtsPanel(interaction)),
	checkin: openCheckin,
	profile: openProfileCard,
	fortune: (interaction) => openFortune(interaction),
	games: openGamePicker,
	emoji: openEmojiMaker,
	settings: forManagers(openSettingsPanel),
	giveaway: forManagers(inPrivateReply((interaction) => showGiveawayList(interaction))),
	announce: forManagers(inPrivateReply((interaction) => showAnnounceList(interaction)))
};

/** 도움말은 어디서나 열려서, 버튼을 누를 때 그 명령의 기능 스위치와 채널 제한을 다시 확인해요. 아직 응답하지 않은 상호작용이어야 해요. */
export async function openHelpTarget(interaction: ButtonInteraction<'cached'>, target: HelpTarget): Promise<void> {
	await assertCommandUsable(interaction, HELP_BUTTONS[target].command);
	await OPENERS[target](interaction);
}
