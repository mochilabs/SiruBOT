import { ApplyOptions } from '@sapphire/decorators';
import type { Command } from '@sapphire/framework';
import * as pause from '../subcommands/pause.ts';
import { MusicActionCommand } from '../utils/musicActionCommand.ts';

@ApplyOptions<Command.Options>({ enabled: true, name: 'pause', description: pause.descriptionEn, fullCategory: ['음악'] })
export class PauseCommand extends MusicActionCommand {
	protected readonly action = pause;
}
