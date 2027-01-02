import { emoji } from '@sirubot/utils';
import type { Track } from 'lavalink-client';
import { describe, expect, it } from 'vitest';
import { playStarted, trackAdded, trackAddedProps } from './play.ts';

const track = {
	info: { title: '노래', author: '가수', duration: 180_000, uri: 'https://example.com/a', artworkUrl: null, identifier: 'a' },
	requester: { id: '123' }
} as unknown as Track;

const text = (component: { toJSON(): unknown }) => JSON.stringify(component.toJSON());

describe('play feedback views', () => {
	const dashboard = { url: 'https://dash.example/servers/1' };

	it('adds a linked dashboard footer to a play start', () => {
		const out = text(playStarted({ track, userId: '123', fromDashboard: dashboard }));
		expect(out).toContain('<@123>님이 재생을 시작했어요!');
		expect(out).toContain('[대시보드](https://dash.example/servers/1)에서 요청했어요');
	});

	it('adds the dashboard footer to a queue add, plain text without a url', () => {
		expect(text(trackAdded({ track, queued: true, position: 2, waitMs: 0, fromDashboard: dashboard }))).toContain(
			'[대시보드](https://dash.example/servers/1)에서 요청했어요'
		);
		expect(text(trackAdded({ track, queued: false, fromDashboard: { url: null } }))).toContain(`${emoji('dashboard')} 대시보드에서 요청했어요`);
		expect(text(trackAdded({ track, queued: false }))).not.toContain('대시보드');
	});

	it('shows the requester only for dashboard requests, where nobody ran a command', () => {
		const requester = `가수  ${emoji('user')} <@123>`;
		expect(text(trackAdded({ track, queued: false, fromDashboard: dashboard }))).toContain(requester);
		expect(text(trackAdded({ track, queued: false }))).not.toContain(requester);
	});

	it('puts a short artist name and the queue position on one line', () => {
		const out = text(trackAdded({ track, queued: true, position: 2, waitMs: 130_000 }));
		expect(out).toContain(`-# ${emoji('artist')} 가수  ${emoji('hourglass')} 대기열 2번째, 약 2분 10초 뒤 재생`);
	});

	it('puts the queue position and wait on their own footer line after a long artist name', () => {
		const longName = { ...track, info: { ...track.info, author: '이름이 아주 긴 가수' } } as Track;
		const out = text(trackAdded({ track: longName, queued: true, position: 2, waitMs: 130_000 }));
		expect(out).toContain('노래를 대기열에 추가했어요.');
		expect(out).toContain(`-# ${emoji('hourglass')} 대기열 2번째, 약 2분 10초 뒤 재생`);
		expect(out).not.toContain('남음');
	});

	it('drops the wait when a stream makes it unknown', () => {
		const out = text(trackAdded({ track, queued: true, position: 1, waitMs: null }));
		expect(out).toContain(`${emoji('hourglass')} 대기열 1번째`);
		expect(out).not.toContain('뒤 재생');
	});

	it('does not call a track queued when it already became the current song', () => {
		const other = { ...track, info: { ...track.info, identifier: 'b' } } as Track;
		const player = { position: 0, queue: { current: track, tracks: [other] } } as never;
		expect(trackAddedProps(player, track).queued).toBe(false);
	});
});
