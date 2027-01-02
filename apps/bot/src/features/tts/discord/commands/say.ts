import { ApplyOptions } from '@sapphire/decorators';
import { Command } from '@sapphire/framework';
import { emoji } from '@sirubot/utils';
import { COMMAND_NAMES } from '@sirubot/utils/commandNames';
import { ApplicationIntegrationType, AutocompleteInteraction, ChatInputCommandInteraction } from 'discord.js';
import { AppError } from '../../../../lib/appError.ts';
import { TTS_CLIP_MAX_CHARS } from '../../application/chatTts.ts';
import { respondSpeakVoices, speak } from '../speak.ts';

@ApplyOptions<Command.Options>({ name: 'say', description: 'Read a sentence aloud in the voice channel.', fullCategory: ['일반'] })
export class SayCommand extends Command {
	public override registerApplicationCommands(registry: Command.Registry) {
		registry.registerChatInputCommand((builder) =>
			builder
				.setIntegrationTypes(ApplicationIntegrationType.GuildInstall)
				.setName(this.name)
				.setNameLocalizations({ ko: COMMAND_NAMES.say })
				.setDescription(this.description)
				.setDescriptionLocalizations({ ko: '쓴 글을 음성 채널에서 읽어요. 음악이 나오는 중이면 곡 위에 겹쳐요.' })
				.addStringOption((option) =>
					option
						.setName('text')
						.setNameLocalizations({ ko: '내용' })
						.setDescription(`Text to read (up to ${TTS_CLIP_MAX_CHARS} characters).`)
						.setDescriptionLocalizations({ ko: `음성으로 읽을 문장이에요. (${TTS_CLIP_MAX_CHARS}자까지)` })
						.setMaxLength(TTS_CLIP_MAX_CHARS)
						.setRequired(true)
				)
				.addStringOption((option) =>
					option
						.setName('voice')
						.setNameLocalizations({ ko: '음성' })
						.setDescription('Voice for this sentence only (defaults to your setting).')
						.setDescriptionLocalizations({ ko: '이번 문장만 읽을 음성이에요. 비우면 내 설정을 써요.' })
						.setAutocomplete(true)
				)
		);
	}

	public override async autocompleteRun(interaction: AutocompleteInteraction) {
		await respondSpeakVoices(interaction).catch(() => interaction.respond([]).catch(() => undefined));
	}

	public override async chatInputRun(interaction: ChatInputCommandInteraction) {
		if (!interaction.inCachedGuild()) {
			throw new AppError('forbidden', `${emoji('error')} 서버 안에서만 사용할 수 있어요.`, { ephemeral: true });
		}
		await speak(interaction, {
			text: interaction.options.getString('text', true),
			voiceId: interaction.options.getString('voice') ?? undefined
		});
	}
}
