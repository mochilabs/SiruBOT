import type {
	ButtonInteraction,
	MenuActionItemInteraction,
	ModalSubmitInteraction,
	RepliableInteraction,
	StringSelectMenuInteraction
} from 'discord.js';
import { singleFlightPerGuild } from './singleFlight.ts';

type ScreenPress = ButtonInteraction | MenuActionItemInteraction | StringSelectMenuInteraction | ModalSubmitInteraction;

/** 한 메시지를 여러 버튼이 고칠 때, 늦게 끝난 그림이 나중에 누른 화면을 덮지 않게 해요. */
export class ScreenTurns {
	private readonly latest = new Map<string, ScreenPress>();
	private readonly superseded = new WeakSet<RepliableInteraction>();
	private readonly sharing = singleFlightPerGuild();

	/** 누른 순서가 남도록 deferUpdate보다 먼저 불러요. */
	public async run<T>(interaction: ScreenPress, work: () => Promise<T>): Promise<T> {
		const messageId = interaction.message?.id;
		if (!messageId) return work();
		const previous = this.latest.get(messageId);
		if (previous) this.superseded.add(previous);
		this.latest.set(messageId, interaction);
		try {
			return await work();
		} finally {
			if (this.latest.get(messageId) === interaction) this.latest.delete(messageId);
		}
	}

	/** 그사이 같은 메시지에서 다른 버튼을 눌렀으면 고치지 않아요. */
	public async edit(interaction: RepliableInteraction, payload: Parameters<RepliableInteraction['editReply']>[0]): Promise<void> {
		if (!this.superseded.has(interaction)) await interaction.editReply(payload);
	}

	/** 같은 버튼을 연달아 눌러도 앞의 공유가 끝날 때까지는 한 번만 올려요. */
	public async shareOnce(interaction: ButtonInteraction | StringSelectMenuInteraction, share: () => Promise<unknown>): Promise<void> {
		await this.sharing.run<unknown>(`${interaction.message.id}:${interaction.customId}`, () => undefined, share);
	}
}
