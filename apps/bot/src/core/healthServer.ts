import type { Server } from 'node:http';
import { Events, Status } from 'discord.js';
import type { Client } from 'discord.js';
import { getConfig } from '../lib/config.ts';

const UNHEALTHY_GRACE_MS = 120_000;
const SHARD_SAMPLE_INTERVAL_MS = 5_000;

export const startHealthServer = async (client: Client): Promise<Server> => {
	const { createServer } = await import('node:http');
	const healthPort = getConfig().health.port;
	let everReady = false;
	const unhealthySince = new Map<number, number>();
	client.once(Events.ClientReady, () => {
		everReady = true;
	});

	// isReady()는 첫 READY 뒤 계속 true라서 샤드별 상태를 봐요.
	const sampleShards = () => {
		everReady ||= client.isReady();
		if (!everReady) return;
		for (const [id, shard] of client.ws.shards) {
			if (shard.status === Status.Ready) unhealthySince.delete(id);
			else if (!unhealthySince.has(id)) unhealthySince.set(id, Date.now());
		}
	};
	sampleShards();
	const sampler = setInterval(sampleShards, SHARD_SAMPLE_INTERVAL_MS);
	sampler.unref();

	const healthServer = createServer((_req, res) => {
		sampleShards();
		// 부팅 구간(READY 이전)은 503, 준비 뒤의 일시 재연결·resume은 유예 동안 200을 유지해 restart가 증폭되는 것을 막아요.
		const isHealthy = everReady && client.ws.shards.size > 0 && [...unhealthySince.values()].every((at) => Date.now() - at < UNHEALTHY_GRACE_MS);
		const shards = Object.fromEntries(client.ws.shards.map((shard, id) => [id, Status[shard.status]]));
		res.writeHead(isHealthy ? 200 : 503, { 'Content-Type': 'application/json' });
		res.end(JSON.stringify({ ok: isHealthy, ready: client.isReady(), everReady, wsStatus: client.ws.status, shards }));
	});
	healthServer.on('close', () => clearInterval(sampler));
	healthServer.listen(healthPort, '0.0.0.0', () => {
		client.logger.info(`Health check server listening on :${healthPort}`);
	});
	return healthServer;
};
