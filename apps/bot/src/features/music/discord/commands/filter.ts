import { ApplyOptions } from '@sapphire/decorators';
import type { Command } from '@sapphire/framework';
import * as filter from '../subcommands/filter.ts';
import { MusicActionCommand } from '../utils/musicActionCommand.ts';

@ApplyOptions<Command.Options>({ enabled: true, name: 'filter', description: filter.descriptionEn, fullCategory: ['음악'] })
export class FilterCommand extends MusicActionCommand {
	protected readonly action = filter;
}
