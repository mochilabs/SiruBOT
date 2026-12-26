import { beforeEach, describe, expect, it, vi } from 'vitest';
import { voiceServerView, type VoiceServerViewProps } from './voiceServer.ts';

const mocks = vi.hoisted(() => ({ dashboardUrl: 'https://dash.example' as string | null }));
vi.mock('../../../../lib/config.ts', () => ({ getConfig: () => ({ links: { dashboardUrl: mocks.dashboardUrl } }) }));
vi.mock('@sirubot/utils', async (original) => ({ ...(await original<typeof import('@sirubot/utils')>()), emoji: (name: string) => name }));

const view = (over: Partial<VoiceServerViewProps> = {}) =>
	voiceServerView({
		nodeId: 'BETA-1',
		connected: true,
		now: { at: 0, pingMs: 23, playing: 8 },
		uptime: '3일 4시간',
		imageName: 'voice-server.png',
		...over
	}).toJSON().components as Array<{ type: number; content?: string; components?: unknown[]; items?: unknown[] }>;

describe('음성 서버 화면', () => {
	beforeEach(() => void (mocks.dashboardUrl = 'https://dash.example'));

	it('이름, 상태, 숫자, 그래프, 대시보드 버튼을 보여요', () => {
		const [text, graph, buttons] = view();
		expect(text!.content!.split('\n')).toEqual([
			'### radio_wave 음성 서버 BETA-1',
			'status_on 잘 연결돼 있어요.',
			'-# 응답 속도 23ms, 재생 중인 서버 8곳, 켜진 지 3일 4시간'
		]);
		expect(graph!.items).toEqual([
			expect.objectContaining({ media: { url: 'attachment://voice-server.png' }, description: expect.stringContaining('23ms') })
		]);
		expect(buttons!.components).toEqual([expect.objectContaining({ label: '대시보드로 가기', url: 'https://dash.example/shards' })]);
	});

	it('느리거나 끊겼으면 그렇게 알려요', () => {
		expect(view({ now: { at: 0, pingMs: 200, playing: 1 } })[0]!.content).toContain('status_wait 연결돼 있지만 응답이 조금 느려요.');
		const down = view({ connected: false, now: { at: 0, pingMs: null, playing: null }, uptime: null })[0]!.content!;
		expect(down).toContain('status_error 연결이 끊겨서 다시 연결하고 있어요.');
		expect(down).not.toContain('-#');
	});

	it('그래프나 대시보드 주소가 없으면 그 줄만 빼요', () => {
		mocks.dashboardUrl = null;
		expect(view({ imageName: null })).toHaveLength(1);
	});
});
