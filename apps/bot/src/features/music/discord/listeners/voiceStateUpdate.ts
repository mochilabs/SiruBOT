import { ApplyOptions } from '@sapphire/decorators';
import { Events, Listener } from '@sapphire/framework';
import { MessageFlags, VoiceState } from 'discord.js';
import { notice } from '../../../../lib/notice.ts';
import { emoji } from '@sirubot/utils';
import { getConfig } from '../../../../lib/config.ts';
import { inGuildTheme } from '../../../../lib/guildThemeScope.ts';
import * as guildChannels from '../../../../services/guildSettings/channels.ts';
import { listeningMembers } from '../../lavalink/player/listeners.ts';

const PANEL_LEAVE_NOTICE_LIFETIME_MS = 5_000;

@ApplyOptions<Listener.Options>({
	event: Events.VoiceStateUpdate
})
export class VoiceStateUpdateListener extends Listener {
	private get LEAVE_TIMEOUT_MS(): number {
		return getConfig().playback.leaveTimeoutMs;
	}

	public override run(oldState: VoiceState, newState: VoiceState) {
		const guildId = oldState.guild.id;
		const player = this.container.audio?.getPlayer(guildId);

		if (!player) return;

		if (newState.member?.id === this.container.client.user?.id) {
			if (!newState.channelId) {
				this.clearTimer(guildId);
				return;
			}

			if (!newState.channel) return;
			this.checkEmptyChannel(newState.channel, guildId);
			return;
		}

		if (oldState.channelId === player.voiceChannelId || newState.channelId === player.voiceChannelId) {
			const channel = oldState.channelId === player.voiceChannelId ? oldState.channel : newState.channel;
			if (channel) {
				this.checkEmptyChannel(channel, guildId);
			}
		}
	}

	private checkEmptyChannel(channel: VoiceState['channel'], guildId: string) {
		if (!channel) return;

		if (listeningMembers(channel).size === 0) {
			if (this.container.voiceLeaveTimers.has(guildId)) return;
			this.container.logger.debug(
				`[VoiceStateUpdate] Channel ${channel.id} is empty (or everyone deafened). Starting 5 minute leave timer for guild ${guildId}.`
			);

			this.container.voiceLeaveTimers.set(
				guildId,
				async () => {
					try {
						const livePlayer = this.container.audio?.getPlayer(guildId);
						if (!livePlayer) {
							this.container.logger.debug(
								`[VoiceStateUpdate] Player for guild ${guildId} is gone, skipping the empty-channel leave notice.`
							);
							return;
						}
						this.container.logger.info(`[VoiceStateUpdate] Leaving empty voice channel in guild ${guildId} after 5 minutes.`);
						if (livePlayer.textChannelId) {
							const textChannel = this.container.client.channels.cache.get(livePlayer.textChannelId);
							if (textChannel?.isSendable()) {
								const sent = await textChannel.send({
									components: [
										await inGuildTheme(guildId, () =>
											notice(`${emoji('sleep')} 오랫동안 듣는 사람이 없어서 음성 채널에서 나왔어요.`)
										)
									],
									flags: [MessageFlags.IsComponentsV2]
								});
								const panelChannelId = await guildChannels.getPanelChannel(this.container.guildService, guildId).catch(() => null);
								if (panelChannelId && panelChannelId === livePlayer.textChannelId) {
									const timer = setTimeout(() => void sent.delete().catch(() => null), PANEL_LEAVE_NOTICE_LIFETIME_MS);
									timer.unref?.();
								}
							}
						}
						livePlayer.transitionState.stopByCommand = true;
						await livePlayer.destroy();
					} catch (error) {
						this.container.logger.error(`[VoiceStateUpdate] Failed to leave empty voice channel in guild ${guildId}:`, error);
					}
				},
				this.LEAVE_TIMEOUT_MS
			);
		} else {
			if (this.container.voiceLeaveTimers.has(guildId)) {
				this.container.logger.debug(`[VoiceStateUpdate] User joined channel ${channel.id}. Cancelling leave timer for guild ${guildId}.`);
				this.clearTimer(guildId);
			}
		}
	}

	private clearTimer(guildId: string) {
		this.container.voiceLeaveTimers.clear(guildId);
	}
}
