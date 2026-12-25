import { emoji } from '@sirubot/utils';
import { describe, expect, it } from 'vitest';
import { averageGatewayPing, buildPingLines, formatRemaining, type PingFacts } from './pingSummary.ts';

const NOW = 1_000_000_000;
const base: PingFacts = {
	now: NOW,
	guildId: 'g1',
	commandMs: 100,
	gatewayMs: 50,
	redisReady: true,
	nodes: [{ id: 'A', connected: true, ping: 10 }],
	guildNodeId: null,
	notice: null,
	errors: []
};

describe('buildPingLines', () => {
	it('is a single healthy sentence when nothing is wrong', () => {
		const lines = buildPingLines(base);
		expect(lines).toHaveLength(1);
		expect(lines[0]).toContain('모든 연결이 정상이에요. 명령어 100ms, 게이트웨이 50ms예요.');
	});

	it('treats Discord latency under 200ms as normal and 300ms+ as error', () => {
		expect(buildPingLines({ ...base, commandMs: 199, gatewayMs: 199 })[0]).toContain('모든 연결이 정상이에요');
		expect(buildPingLines({ ...base, commandMs: 200 })[0]).toContain('조금 느려요');
		expect(buildPingLines({ ...base, gatewayMs: 200 })[0]).toContain('조금 느려요');
		expect(buildPingLines({ ...base, gatewayMs: 199.6 })[0]).toContain('조금 느려요');
		expect(buildPingLines({ ...base, gatewayMs: -1 })[0]).toContain('조금 느려요');
		expect(buildPingLines({ ...base, gatewayMs: 300 })[0]).toContain(emoji('error'));
	});

	it('keeps music node threshold at 150ms and error at 300ms', () => {
		expect(buildPingLines({ ...base, nodes: [{ id: 'A', connected: true, ping: 149 }] })[0]).toContain('모든 연결이 정상이에요');
		expect(buildPingLines({ ...base, nodes: [{ id: 'A', connected: true, ping: 150 }] })[0]).toContain('조금 느려요');
		expect(buildPingLines({ ...base, nodes: [{ id: 'A', connected: true, ping: 300 }] })[0]).toContain(emoji('error'));
	});

	it('names a node only when it is the slow one', () => {
		const lines = buildPingLines({ ...base, nodes: [...base.nodes, { id: 'B', connected: true, ping: 200 }] });
		expect(lines[0]).toContain('조금 느려요');
		expect(lines[0]).toContain('음악 노드 B 200ms');
		expect(lines[0]).not.toContain('노드 A');
	});

	it('puts an active notice first with the time left', () => {
		const lines = buildPingLines({ ...base, notice: { message: '점검 중', expiresAt: NOW + 40 * 60_000 } });
		expect(lines[0]).toContain('점검 중');
		expect(lines[0]).toContain('약 40분 뒤 종료 예정');
	});

	it('ignores an expired notice and errors outside the window', () => {
		const lines = buildPingLines({
			...base,
			notice: { message: 'x', expiresAt: NOW - 1 },
			errors: [{ type: 'node_error', guildId: null, nodeId: 'A', count: 1, at: NOW - 11 * 60_000 }]
		});
		expect(lines).toHaveLength(1);
	});

	it('summarizes recent errors with the newest one and how long ago', () => {
		const lines = buildPingLines({
			...base,
			errors: [
				{ type: 'track_error', guildId: null, nodeId: null, count: 2, at: NOW - 5 * 60_000 },
				{ type: 'node_disconnect', guildId: null, nodeId: 'A', count: 1, at: NOW - 3 * 60_000 }
			]
		});
		expect(lines[1]).toContain('오류 3건');
		expect(lines[1]).toContain('3분 전 A 노드 끊김');
	});

	it('reports a disconnected node as affecting this server', () => {
		const lines = buildPingLines({ ...base, nodes: [{ id: 'A', connected: false, ping: -1 }], guildNodeId: 'A' });
		expect(lines[0]).toContain('음악 노드 A 연결이 끊겨 있어요');
		expect(lines[1]).toContain('영향을 받고 있어요');
	});

	it('says a server without a player is unaffected only when there are recent errors', () => {
		const error = { type: 'track_error', guildId: 'g2', nodeId: null, count: 1, at: NOW - 60_000 };
		expect(buildPingLines({ ...base, errors: [error] }).at(-1)).toContain('영향이 없어요');
		expect(buildPingLines({ ...base, guildNodeId: 'A', errors: [error] }).at(-1)).toContain('영향이 없어요');
		expect(buildPingLines({ ...base, guildNodeId: 'A' })).toHaveLength(1);
	});
});

describe('averageGatewayPing', () => {
	it('ignores uninitialized shards and returns -1 when none are ready', () => {
		expect(averageGatewayPing([{ ping: -1 }, { ping: 60 }, { ping: 80 }])).toBe(70);
		expect(averageGatewayPing([{ ping: -1 }])).toBe(-1);
	});
});

describe('formatRemaining', () => {
	it('picks minutes, hours or days', () => {
		expect(formatRemaining(30_000)).toBe('1분');
		expect(formatRemaining(90 * 60_000)).toBe('2시간');
		expect(formatRemaining(48 * 60 * 60_000)).toBe('2일');
	});
});
