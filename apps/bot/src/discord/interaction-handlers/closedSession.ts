import { ApplyOptions } from '@sapphire/decorators';
import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import { MessageFlags, type ButtonInteraction, type StringSelectMenuInteraction } from 'discord.js';
import { customIdNamespace } from '../../lib/customId.ts';
import { expiredScreen } from '../../lib/expiredScreen.ts';
import type { ReopenableScreen } from '../../lib/screenIds.ts';

type SessionComponent = ButtonInteraction | StringSelectMenuInteraction;

/** 나만 보이는 세션 화면의 네임스페이스와 [다시 열기]로 열 화면이에요. null이면 다시 열 수 없는 화면이에요. */
const SESSION_NAMESPACES: ReadonlyMap<string, ReopenableScreen | null> = new Map([
	['library', 'library'],
	['recommend', 'recommend'],
	['track-save', null],
	['tts-dictionary', 'tts-dictionary'],
	['tts-voice', 'tts-voices'],
	['giveaway-setup', 'giveaway'],
	['announce-draft', 'announce'],
	['privacy', 'privacy'],
	['ai-memory', 'ai-memory']
]);

/** 봇이 다시 켜졌거나 시간이 지나 세션이 끝난 화면은 버튼을 받을 곳이 없어요. 그런 화면을 누르면 닫힌 화면으로 바꿔 줘요. */
@ApplyOptions<InteractionHandler.Options>({ interactionHandlerType: InteractionHandlerTypes.MessageComponent })
export class ClosedSessionHandler extends InteractionHandler {
	public override parse(interaction: SessionComponent) {
		const screen = SESSION_NAMESPACES.get(customIdNamespace(interaction.customId) ?? '');
		if (screen === undefined || !interaction.message.flags.has(MessageFlags.Ephemeral)) return this.none();
		return this.container.sessionMessages.has(interaction.message.id) ? this.none() : this.some(screen);
	}

	public override async run(interaction: SessionComponent, screen: ReopenableScreen | null) {
		await interaction.update({ components: [expiredScreen(screen ?? undefined)], flags: [MessageFlags.IsComponentsV2] });
	}
}
