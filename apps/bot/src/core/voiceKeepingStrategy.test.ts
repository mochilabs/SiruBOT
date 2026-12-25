import { SimpleShardingStrategy } from 'discord.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setConfigForTesting } from '../lib/config.ts';
import { makeTestConfig } from '../lib/config.testing.ts';
import { createBotClient } from './botClient.ts';
import { VoiceKeepingShardingStrategy } from './voiceKeepingStrategy.ts';

afterEach(() => {
	vi.restoreAllMocks();
	setConfigForTesting(null);
});

describe('게이트웨이를 닫을 때 음성 채널에 남기', () => {
	it('정상 종료 코드(1000) 대신 음성 상태가 남는 코드로 닫아요', async () => {
		const destroy = vi.spyOn(SimpleShardingStrategy.prototype, 'destroy').mockResolvedValue();
		await new VoiceKeepingShardingStrategy({} as never).destroy({ code: 1000, reason: 'Manager was destroyed' });
		expect(destroy).toHaveBeenCalledWith({ code: 4000, reason: 'Manager was destroyed' });
	});

	it('봇 클라이언트가 이 방식으로 닫아요', () => {
		setConfigForTesting(makeTestConfig());
		const client = createBotClient([0], 1);
		expect(client.options.ws?.buildStrategy?.({} as never)).toBeInstanceOf(VoiceKeepingShardingStrategy);
	});
});
