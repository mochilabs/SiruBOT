import { SimpleShardingStrategy, type WebSocketShardDestroyOptions } from 'discord.js';

const RESUMABLE_CLOSE_CODE = 4000;

/**
 * Discord drops the bot from its voice channels as soon as the gateway closes with 1000 or 1001, and that also ends the voice
 * connection Lavalink is playing on. Any other code keeps the voice state long enough for the restarted bot to resume it.
 */
export class VoiceKeepingShardingStrategy extends SimpleShardingStrategy {
	public override destroy(options?: Omit<WebSocketShardDestroyOptions, 'recover'>): Promise<void> {
		return super.destroy({ ...options, code: RESUMABLE_CLOSE_CODE });
	}
}
