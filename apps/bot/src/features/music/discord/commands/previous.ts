import { ApplyOptions } from '@sapphire/decorators';
import type { Command } from '@sapphire/framework';
import * as previous from '../subcommands/previous.ts';
import { MusicActionCommand } from '../utils/musicActionCommand.ts';

@ApplyOptions<Command.Options>({ enabled: true, name: 'previous', description: previous.descriptionEn, fullCategory: ['음악'] })
export class PreviousCommand extends MusicActionCommand {
	protected readonly action = previous;
}
