import { ApplyOptions } from '@sapphire/decorators';
import { Events, Listener } from '@sapphire/framework';
import { SubcommandPluginEvents, type ChatInputSubcommandErrorPayload } from '@sapphire/plugin-subcommands';

/** 하위 명령어 플러그인은 오류를 로그로만 남겨요. 누른 사람도 이유를 보도록 일반 명령어 오류로 넘겨요. */
@ApplyOptions<Listener.Options>({ event: SubcommandPluginEvents.ChatInputSubcommandError })
export class ChatInputSubcommandError extends Listener {
	public override run(error: unknown, { interaction, command }: ChatInputSubcommandErrorPayload) {
		// 플러그인은 걸린 시간을 재지 않고, 받는 쪽도 쓰지 않아요.
		this.container.client.emit(Events.ChatInputCommandError, error, { interaction, command, duration: 0 });
	}
}
