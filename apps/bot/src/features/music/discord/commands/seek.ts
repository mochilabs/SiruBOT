import { ApplyOptions } from '@sapphire/decorators';
import type { Command } from '@sapphire/framework';
import * as seek from '../subcommands/seek.ts';
import { MusicActionCommand } from '../utils/musicActionCommand.ts';

@ApplyOptions<Command.Options>({ enabled: true, name: 'seek', description: seek.descriptionEn, fullCategory: ['음악'] })
export class SeekCommand extends MusicActionCommand {
	protected readonly action = seek;
}
