import { ApplyOptions } from '@sapphire/decorators';
import type { Command } from '@sapphire/framework';
import * as lyrics from '../subcommands/lyrics.ts';
import { MusicActionCommand } from '../utils/musicActionCommand.ts';

@ApplyOptions<Command.Options>({ enabled: true, name: 'lyrics', description: lyrics.descriptionEn, fullCategory: ['음악'] })
export class LyricsCommand extends MusicActionCommand {
	protected readonly action = lyrics;
}
