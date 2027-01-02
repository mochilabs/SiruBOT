import { Command } from '@sapphire/framework';
import { COMMAND_NAMES, type CommandName } from '@sirubot/utils/commandNames';
import { ApplicationIntegrationType, type ChatInputCommandInteraction, type SlashCommandBuilder } from 'discord.js';
import { runSubcommandPreconditions } from '../../../../lib/subcommandDispatcher.ts';
import { deletePanelNoticeLater } from '../../lavalink/panelNotice.ts';
import type { CustomPlayer } from '../../lavalink/player/customPlayer.ts';
import { musicMemberPreconditionError } from './preconditions.ts';

export interface MusicAction {
	name: CommandName;
	description: string;
	preconditions: string[];
	addOptions?(builder: SlashCommandBuilder): unknown;
	/** 한 줄 결과만 답하는 명령은 고정 패널 채널에서 답을 잠시 뒤에 지워요. */
	shortReply?: boolean;
	run(interaction: ChatInputCommandInteraction<'cached'>): Promise<unknown>;
}

/** 쓰면 바로 실행되는 음악 명령의 바탕이에요. 동작은 `subcommands/`의 파일 하나가 맡아요. */
export abstract class MusicActionCommand extends Command {
	protected abstract readonly action: MusicAction;

	public override registerApplicationCommands(registry: Command.Registry) {
		const { action } = this;
		registry.registerChatInputCommand((builder) => {
			builder
				.setIntegrationTypes(ApplicationIntegrationType.GuildInstall)
				.setName(action.name)
				.setNameLocalizations({ ko: COMMAND_NAMES[action.name] })
				.setDescription(this.description)
				.setDescriptionLocalizations({ ko: action.description });
			action.addOptions?.(builder);
		});
	}

	public override async chatInputRun(interaction: ChatInputCommandInteraction) {
		const error = musicMemberPreconditionError(interaction);
		if (error) throw error;

		const cached = interaction as ChatInputCommandInteraction<'cached'>;
		await runSubcommandPreconditions(this, cached, this.action.preconditions);
		await this.action.run(cached);

		const player = this.container.audio.getPlayer(cached.guildId) as CustomPlayer | undefined;
		if (player?.queue.current) this.container.playerNotifier.updateController(player);

		if (this.action.shortReply) {
			const reply = await cached.fetchReply().catch(() => null);
			await deletePanelNoticeLater(this.container.guildService, cached.guildId, reply, this.container.guildJobScheduler);
		}
	}
}
