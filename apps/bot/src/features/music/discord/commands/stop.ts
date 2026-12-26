import { ApplyOptions } from '@sapphire/decorators';
import type { Command } from '@sapphire/framework';
import * as stop from '../subcommands/stop.ts';
import { MusicActionCommand } from '../utils/musicActionCommand.ts';

@ApplyOptions<Command.Options>({ enabled: true, name: 'stop', description: stop.descriptionEn, fullCategory: ['음악'] })
export class StopCommand extends MusicActionCommand {
	protected readonly action = stop;
}
