import { ApplyOptions } from '@sapphire/decorators';
import { Command } from '@sapphire/framework';
import { buildPingLines } from '../pingSummary.ts';
import { pingView } from '../views/ping.ts';
import { ApplicationIntegrationType, ChatInputCommandInteraction, MessageFlags } from 'discord.js';

@ApplyOptions<Command.Options>({
	enabled: true,
	name: 'ping',
	description: 'Show gateway, Redis, and Lavalink latency.',
	fullCategory: ['일반']
})
export class PingCommand extends Command {
	public override registerApplicationCommands(registry: Command.Registry) {
		registry.registerChatInputCommand((builder) => {
			builder
				.setIntegrationTypes(ApplicationIntegrationType.GuildInstall)
				.setName(this.name)
				.setDescription(this.description)
				.setNameLocalizations({ ko: '핑' })
				.setDescriptionLocalizations({ ko: '봇과 각 구간의 연결 상태를 보여드려요.' });
		});
	}

	public override async chatInputRun(interaction: ChatInputCommandInteraction) {
		const deferStart = Date.now();
		await interaction.deferReply();
		const apiRoundTrip = Date.now() - interaction.createdTimestamp;
		const deferOverhead = Date.now() - deferStart;

		const { client, audio, redisStore } = this.container;

		const pings = [...client.ws.shards.values()].map((shard) => shard.ping).filter((ping) => ping >= 0);
		const gatewayMs = pings.length > 0 ? pings.reduce((a, b) => a + b, 0) / pings.length : -1;
		const commandMs = apiRoundTrip + deferOverhead;

		const nodes = audio
			? [...audio.nodeManager.nodes.values()].map((node) => ({ id: node.id, connected: node.connected, ping: node.heartBeatPing }))
			: [];
		const guildNodeId = interaction.guildId ? (audio?.getPlayer(interaction.guildId)?.node.id ?? null) : null;

		const [notice, errors] = await Promise.all([
			this.container.incidentNotice.current().catch(() => null),
			this.container.dataApi.fetchRecentPlaybackErrors().catch(() => [])
		]);

		const lines = buildPingLines({
			now: Date.now(),
			guildId: interaction.guildId,
			commandMs,
			gatewayMs,
			redisReady: redisStore.ready,
			nodes,
			guildNodeId,
			notice,
			errors
		});

		await interaction.editReply({
			components: [pingView(lines)],
			flags: [MessageFlags.IsComponentsV2]
		});
	}
}
