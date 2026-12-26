import { ApplyOptions } from '@sapphire/decorators';
import type { Command } from '@sapphire/framework';
import * as repeat from '../subcommands/repeat.ts';
import { MusicActionCommand } from '../utils/musicActionCommand.ts';

@ApplyOptions<Command.Options>({ enabled: true, name: 'repeat', description: repeat.descriptionEn, fullCategory: ['음악'] })
export class RepeatCommand extends MusicActionCommand {
	protected readonly action = repeat;
}
