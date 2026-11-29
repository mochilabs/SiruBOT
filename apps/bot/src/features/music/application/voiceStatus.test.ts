import { describe, expect, it, vi } from 'vitest';
import { formatVoiceStatus, VoiceStatusService } from './voiceStatus.ts';

function setup(initialStatus: string | null = null, statusField = true) {
	let status = initialStatus;
	const rest = {
		get: vi.fn(async () => (statusField ? { status } : {})),
		put: vi.fn(async (_route: string, options: { body: { status: string } }) => {
			status = options.body.status || null;
		})
	};
	const logger = { debug: vi.fn() } as never;
	const service = new VoiceStatusService({ logger, getClient: () => ({ rest }) as never });
	return { service, rest, setStatus: (value: string | null) => (status = value), getStatus: () => status };
}

const track = { title: 'NIGHT DANCER', author: 'imase' };

describe('VoiceStatusService', () => {
	it('writes the track when the channel status is empty', async () => {
		const { service, getStatus } = setup();
		service.showTrack('g', 'c', track);
		await service.stop();
		expect(getStatus()).toBe('🎵 imase - NIGHT DANCER');
	});

	it('never overwrites a status the user set', async () => {
		const { service, rest } = setup('내가 정한 상태');
		service.showTrack('g', 'c', track);
		await service.stop();
		expect(rest.put).not.toHaveBeenCalled();
	});

	it('replaces its own previous value on the next track and skips duplicates', async () => {
		const { service, rest, getStatus } = setup();
		service.showTrack('g', 'c', track);
		service.showTrack('g', 'c', track);
		service.showTrack('g', 'c', { title: 'Overdose', author: 'natori' });
		await service.stop();
		expect(rest.put).toHaveBeenCalledTimes(2);
		expect(getStatus()).toBe('🎵 natori - Overdose');
	});

	it('clears only a value it wrote', async () => {
		const owned = setup();
		owned.service.showTrack('g', 'c', track);
		owned.service.clear('g');
		await owned.service.stop();
		expect(owned.getStatus()).toBeNull();

		const edited = setup();
		edited.service.showTrack('g', 'c', track);
		await new Promise((resolve) => setTimeout(resolve, 0));
		edited.setStatus('사용자가 바꿈');
		edited.service.clear('g');
		await edited.service.stop();
		expect(edited.getStatus()).toBe('사용자가 바꿈');
	});

	it('treats a bot-formatted status as its own after a restart', async () => {
		const { service, getStatus } = setup('🎵 old - song');
		service.showTrack('g', 'c', track);
		await service.stop();
		expect(getStatus()).toBe('🎵 imase - NIGHT DANCER');

		const cleared = setup('🎵 old - song');
		cleared.service.clear('g', 'c');
		await cleared.service.stop();
		expect(cleared.getStatus()).toBeNull();
	});

	it('does nothing when the channel response has no status field', async () => {
		const { service, rest } = setup(null, false);
		service.showTrack('g', 'c', track);
		await service.stop();
		expect(rest.put).not.toHaveBeenCalled();
	});

	it('retries ownership after a failed clear', async () => {
		const { service, rest, getStatus } = setup();
		service.showTrack('g', 'c', track);
		await new Promise((resolve) => setTimeout(resolve, 0));
		rest.put.mockRejectedValueOnce(new Error('boom'));
		service.clear('g');
		await new Promise((resolve) => setTimeout(resolve, 0));
		service.clear('g');
		await service.stop();
		expect(getStatus()).toBeNull();
	});

	it('moves the status to the new channel', async () => {
		const { service, rest } = setup();
		service.showTrack('g', 'a', track);
		await new Promise((resolve) => setTimeout(resolve, 0));
		service.moveTo('g', 'b', track);
		await service.stop();
		const targets = rest.put.mock.calls.map((call) => call[0]);
		expect(targets).toContain('/channels/b/voice-status');
	});

	it('swallows API failures', async () => {
		const { service, rest } = setup();
		rest.put.mockRejectedValue(new Error('Missing Permissions'));
		service.showTrack('g', 'c', track);
		await expect(service.stop()).resolves.toBeUndefined();
	});

	it('truncates long text to the Discord limit', () => {
		expect(Array.from(formatVoiceStatus({ title: 'a'.repeat(900), author: 'x' })).length).toBe(500);
		const emoji = Array.from(formatVoiceStatus({ title: '😀'.repeat(600), author: 'x' }));
		expect(emoji.at(-2)).toBe('😀');
	});
});
