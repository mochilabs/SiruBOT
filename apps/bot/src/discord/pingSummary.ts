import { emoji } from '@sirubot/utils';
import type { RecentPlaybackError } from '../services/dataApiClient.ts';

export const RECENT_ERROR_WINDOW_MS = 10 * 60_000;

const ERROR_LABELS: Record<string, string> = {
	track_error: '재생 오류',
	track_stuck: '재생 멈춤',
	playback_abort: '재생 중단',
	node_disconnect: '노드 끊김',
	node_error: '노드 오류'
};

type Status = 'success' | 'warning' | 'error';

export interface PingNode {
	id: string;
	connected: boolean;
	ping: number;
}

export interface PingFacts {
	now: number;
	guildId: string | null;
	commandMs: number;
	gatewayMs: number;
	redisReady: boolean;
	nodes: PingNode[];
	guildNodeId: string | null;
	notice: { message: string; expiresAt: number } | null;
	errors: RecentPlaybackError[];
}

function ms(value: number): string {
	return `${Math.round(value)}ms`;
}

export function averageGatewayPing(shards: Iterable<{ ping: number }>): number {
	let sum = 0;
	let count = 0;
	for (const shard of shards) {
		if (shard.ping >= 0) {
			sum += shard.ping;
			count += 1;
		}
	}
	return count > 0 ? sum / count : -1;
}

// 한국에서 디스코드 서버까지는 멀어서 200ms 가까이 나와도 정상이에요.
const DISCORD_NORMAL_MS = 200;
const NODE_NORMAL_MS = 150;
const SLOW_MS = 300;

function latencyStatus(value: number, normalMs: number): Status {
	if (value < 0) return 'warning';
	const rounded = Math.round(value);
	return rounded < normalMs ? 'success' : rounded < SLOW_MS ? 'warning' : 'error';
}

function worstStatus(statuses: Status[]): Status {
	return statuses.includes('error') ? 'error' : statuses.includes('warning') ? 'warning' : 'success';
}

function ago(diffMs: number): string {
	const minutes = Math.floor(diffMs / 60_000);
	return minutes < 1 ? '방금' : `${minutes}분 전`;
}

export function formatRemaining(diffMs: number): string {
	const minutes = Math.max(1, Math.ceil(diffMs / 60_000));
	if (minutes < 60) return `${minutes}분`;
	const hours = Math.round(minutes / 60);
	return hours < 24 ? `${hours}시간` : `${Math.round(hours / 24)}일`;
}

function noticeLine(notice: NonNullable<PingFacts['notice']>, now: number): string {
	const message = notice.message.replace(/\s+/g, ' ').trim().replaceAll('@', '@​');
	return `${emoji('megaphone')} **${message}** (약 ${formatRemaining(notice.expiresAt - now)} 뒤 종료 예정)`;
}

function mainSentence(facts: PingFacts): string {
	const { nodes, redisReady, commandMs, gatewayMs } = facts;
	const problems: string[] = [];
	if (!redisReady) problems.push('저장소(Redis) 연결이 끊겨 있어요');
	if (nodes.length === 0) problems.push('연결된 음악 노드가 없어요');
	for (const node of nodes) if (!node.connected) problems.push(`음악 노드 ${node.id} 연결이 끊겨 있어요`);

	const connected = nodes.filter((node) => node.connected && node.ping >= 0);
	const timings = [
		`명령어 ${ms(commandMs)}`,
		...(gatewayMs >= 0 ? [`게이트웨이 ${ms(gatewayMs)}`] : []),
		...connected.filter((node) => latencyStatus(node.ping, NODE_NORMAL_MS) !== 'success').map((node) => `음악 노드 ${node.id} ${ms(node.ping)}`)
	];
	const status: Status =
		problems.length > 0
			? 'error'
			: worstStatus([
					latencyStatus(commandMs, DISCORD_NORMAL_MS),
					latencyStatus(gatewayMs, DISCORD_NORMAL_MS),
					...connected.map((node) => latencyStatus(node.ping, NODE_NORMAL_MS))
				]);
	const headline =
		problems.length > 0 ? `${problems.join(', ')}.` : status === 'success' ? '모든 연결이 정상이에요.' : '연결은 돼 있지만 조금 느려요.';
	return `${emoji(status)} ${headline} ${timings.join(', ')}예요.`;
}

function errorLine(recent: RecentPlaybackError[], now: number): string | null {
	if (recent.length === 0) return null;
	const total = recent.reduce((sum, error) => sum + error.count, 0);
	const latest = recent.reduce((a, b) => (b.at > a.at ? b : a));
	const label = `${latest.nodeId ? `${latest.nodeId} ` : ''}${ERROR_LABELS[latest.type] ?? latest.type}`;
	return `-# ${emoji('warning')} 최근 10분 동안 오류 ${total}건, 마지막은 ${ago(now - latest.at)} ${label}`;
}

function guildLine(facts: PingFacts, recent: RecentPlaybackError[]): string | null {
	const { guildId, guildNodeId, nodes } = facts;
	if (!guildId) return null;
	const guildErrors = recent.filter((error) => error.guildId === guildId).reduce((sum, error) => sum + error.count, 0);
	if (!guildNodeId) return recent.length > 0 ? `-# ${emoji('info')} 이 서버는 지금 재생 중이 아니라 영향이 없어요.` : null;

	const node = nodes.find((candidate) => candidate.id === guildNodeId);
	if (node && !node.connected) return `-# ${emoji('error')} 이 서버는 ${guildNodeId} 노드에서 재생 중인데 노드가 끊겨 있어서 영향을 받고 있어요.`;
	if (guildErrors > 0)
		return `-# ${emoji('warning')} 이 서버는 ${guildNodeId} 노드에서 재생 중이고, 최근 이 서버에서도 오류가 ${guildErrors}건 있었어요.`;
	return recent.length > 0 ? `-# ${emoji('success')} 이 서버는 ${guildNodeId} 노드에서 재생 중이고 영향이 없어요.` : null;
}

export function buildPingLines(facts: PingFacts): string[] {
	const recent = facts.errors.filter((error) => facts.now - error.at < RECENT_ERROR_WINDOW_MS);
	const lines = [
		facts.notice && facts.notice.expiresAt > facts.now ? noticeLine(facts.notice, facts.now) : null,
		mainSentence(facts),
		errorLine(recent, facts.now),
		guildLine(facts, recent)
	];
	return lines.filter((line): line is string => line !== null);
}
