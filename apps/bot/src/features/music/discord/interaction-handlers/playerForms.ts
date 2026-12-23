import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import { MUSIC_VOLUME_MAX, MUSIC_VOLUME_MIN } from '@sirubot/utils/playerLimits';
import { MessageFlags, type ModalSubmitInteraction } from 'discord.js';
import { AppError } from '../../../../lib/appError.ts';
import * as guildPlayback from '../../../../services/guildSettings/playback.ts';
import { actorFromMember } from '../../application/actor.ts';
import type { CustomPlayer } from '../../lavalink/player/customPlayer.ts';
import { controllerId } from '../customIds.ts';
import { openLyrics } from '../managers/lyricsSession.ts';
import { GUARD_MESSAGES, guardPlayerAccess } from '../utils/interactionGuards.ts';
import { parseTimeToMs } from '../utils/timeParse.ts';
import { seekSuccess } from '../views/seek.ts';
import { volumeOverview } from '../views/volume.ts';

const TTS_VOLUME_MAX = 150;
const TTS_DUCK_MAX = 100;

const FORMS = ['seekForm', 'volumeForm', 'lyricsForm'] as const;
type PlayerForm = (typeof FORMS)[number];

const isPlayerForm = (action: string | undefined): action is PlayerForm => (FORMS as readonly (string | undefined)[]).includes(action);

function parseLevel(raw: string, label: string, min: number, max: number): number {
	const text = raw.trim().replace(/%$/, '');
	const value = Number(text);
	if (!/^\d+$/.test(text) || value < min || value > max) {
		throw new AppError('invalid_input', `${emoji('error')} ${label}는 **${min}**부터 **${max}**까지 숫자로 써 주세요.`, { ephemeral: true });
	}
	return value;
}

export default class PlayerFormsHandler extends InteractionHandler {
	public constructor(ctx: InteractionHandler.LoaderContext, options: InteractionHandler.Options) {
		super(ctx, { ...options, interactionHandlerType: InteractionHandlerTypes.ModalSubmit });
	}

	public override parse(interaction: ModalSubmitInteraction) {
		if (!interaction.inCachedGuild()) return this.none();
		const action = controllerId.decode(interaction.customId)?.action;
		return isPlayerForm(action) ? this.some(action) : this.none();
	}

	public async run(interaction: ModalSubmitInteraction<'cached'>, form: PlayerForm) {
		if (form === 'lyricsForm') {
			await interaction.deferReply();
			await openLyrics(interaction, interaction.fields.getTextInputValue(controllerId.encode('lyricsQuery')).trim());
			return;
		}
		const player = await guardPlayerAccess(
			interaction,
			this.container.audio.getPlayer(interaction.guildId) as CustomPlayer | undefined,
			GUARD_MESSAGES.djOnlyControl
		);
		if (!player) return;
		await interaction.deferReply({ flags: [MessageFlags.Ephemeral] });
		const view = form === 'seekForm' ? await this.seek(interaction) : await this.changeVolume(interaction);
		await interaction.editReply({ components: [view], flags: [MessageFlags.IsComponentsV2] });
		this.container.playerNotifier.updateController(player);
	}

	private async seek(interaction: ModalSubmitInteraction<'cached'>) {
		const target = parseTimeToMs(interaction.fields.getTextInputValue(controllerId.encode('seekTime'))) ?? Number.NaN;
		const { positionMs } = await this.container.music.seek(actorFromMember(interaction.member), target);
		return seekSuccess({ position: positionMs });
	}

	private async changeVolume(interaction: ModalSubmitInteraction<'cached'>) {
		const read = (id: 'volumeMusic' | 'volumeTts' | 'volumeDuck') => interaction.fields.getTextInputValue(controllerId.encode(id));
		const music = parseLevel(read('volumeMusic'), '노래 크기', MUSIC_VOLUME_MIN, MUSIC_VOLUME_MAX);
		const tts = parseLevel(read('volumeTts'), '낭독 목소리 크기', 0, TTS_VOLUME_MAX);
		const duck = parseLevel(read('volumeDuck'), '낭독하는 동안의 노래 크기', 0, TTS_DUCK_MAX);

		const store = this.container.guildService;
		const { guildId } = interaction;
		if (music !== (await guildPlayback.getVolume(store, guildId))) {
			await this.container.music.setVolume(actorFromMember(interaction.member), music);
		}
		if (tts !== (await guildPlayback.getTtsVolume(store, guildId))) await guildPlayback.updateTtsVolume(store, guildId, tts);
		if (duck !== Math.round((await guildPlayback.getTtsDuck(store, guildId)) * 100)) {
			await guildPlayback.updateTtsDuck(store, guildId, duck / 100);
		}
		return volumeOverview({ volume: music, ttsVolume: tts, ttsDuck: duck / 100 });
	}
}
