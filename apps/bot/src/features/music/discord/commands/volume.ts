import { ApplyOptions } from '@sapphire/decorators';
import type { Command } from '@sapphire/framework';
import * as volume from '../subcommands/volume.ts';
import { MusicActionCommand } from '../utils/musicActionCommand.ts';

@ApplyOptions<Command.Options>({ enabled: true, name: 'volume', description: volume.descriptionEn, fullCategory: ['음악'] })
export class VolumeCommand extends MusicActionCommand {
	protected readonly action = volume;
}
