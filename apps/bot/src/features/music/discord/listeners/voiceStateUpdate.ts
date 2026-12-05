import { ApplyOptions } from '@sapphire/decorators';
import { Events, Listener } from '@sapphire/framework';
import { MessageFlags, VoiceState } from 'discord.js';
import { notice } from '../../../../lib/notice.ts';
import { container } from '@sapphire/pieces';
import { SapphireInterfaceLogger } from '../../../../core/logger.ts';
import { Logger, ILogObj } from 'tslog';
import { CustomPlayer } from '../../lavalink/player/customPlayer.ts';
import { emoji } from '@sirubot/utils';
import { getConfig } from '../../../../lib/config.ts';
import { inGuildTheme } from '../../../../lib/guildThemeScope.ts';

@ApplyOptions<Listener.Options>({
	event: Events.VoiceStateUpdate
})
export class VoiceStateUpdateListener extends Listener {
	private get LEAVE_TIMEOUT_MS(): number {
		return getConfig().playback.leaveTimeoutMs;
	}
	private logger: Logger<ILogObj>;

	public constructor(context: Listener.LoaderContext, options: Listener.Options) {
		super(context, options);
		this.logger = (container.logger as SapphireInterfaceLogger).getSubLogger({ name: 'VoiceStateUpdateListener' });
	}

	public override async run(oldState: VoiceState, newState: VoiceState) {
		const guildId = oldState.guild.id;
		const player = this.container.audio.getPlayer(guildId);

		if (!player) return;

		if (newState.member?.id === this.container.client.user?.id) {
			if (!newState.channelId) {
				this.clearTimer(guildId);
				return;
			}

			if (!newState.channel) return;
			this.checkEmptyChannel(newState.channel, guildId, player);
			return;
		}

		if (oldState.channelId === player.voiceChannelId || newState.channelId === player.voiceChannelId) {
			const channel = oldState.channelId === player.voiceChannelId ? oldState.channel : newState.channel;
			if (channel) {
				this.checkEmptyChannel(channel, guildId, player);
			}
		}
	}

	private checkEmptyChannel(channel: VoiceState['channel'], guildId: string, player: CustomPlayer) {
		if (!channel) return;

		const listeningMembers = channel.members.filter((m) => !m.user.bot && !m.voice.deaf);

		if (listeningMembers.size === 0) {
			this.logger.debug(`Channel ${channel.id} is empty (or everyone deafened). Starting 5 minute leave timer for guild ${guildId}.`);

			this.clearTimer(guildId);

			this.container.voiceLeaveTimers.set(
				guildId,
				async () => {
					try {
						const livePlayer = this.container.audio.getPlayer(guildId);
						if (!livePlayer) {
							this.logger.debug(`Player for guild ${guildId} is gone, skipping the empty-channel leave notice.`);
							return;
						}
						this.logger.info(`Leaving empty voice channel in guild ${guildId} after 5 minutes.`);
						if (livePlayer.textChannelId) {
							const textChannel = this.container.client.channels.cache.get(livePlayer.textChannelId);
							if (textChannel?.isSendable()) {
								await textChannel.send({
									components: [
										await inGuildTheme(guildId, () =>
											notice(`${emoji('sleep')} 장시간 아무도 음악을 듣지 않아서 음성 채널에서 퇴장했어요.`)
										)
									],
									flags: [MessageFlags.IsComponentsV2]
								});
							}
						}
						// Do not display additional message
						player.transitionState.stopByCommand = true;
						await player.destroy();
					} catch (error) {
						this.logger.error(`Failed to leave empty voice channel in guild ${guildId}:`, error);
					}
				},
				this.LEAVE_TIMEOUT_MS
			);
		} else {
			if (this.container.voiceLeaveTimers.has(guildId)) {
				this.logger.debug(`User joined channel ${channel.id}. Cancelling leave timer for guild ${guildId}.`);
				this.clearTimer(guildId);
			}
		}
	}

	private clearTimer(guildId: string) {
		this.container.voiceLeaveTimers.clear(guildId);
	}
}
