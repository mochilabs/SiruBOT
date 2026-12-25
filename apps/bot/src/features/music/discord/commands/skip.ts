import { ApplyOptions } from '@sapphire/decorators';
import type { Command } from '@sapphire/framework';
import * as skip from '../subcommands/skip.ts';
import { MusicActionCommand } from '../utils/musicActionCommand.ts';

@ApplyOptions<Command.Options>({ enabled: true, name: 'skip', description: skip.descriptionEn, fullCategory: ['음악'] })
export class SkipCommand extends MusicActionCommand {
	protected readonly action = skip;
}
