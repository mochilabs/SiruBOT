import { describe, expect, it } from 'vitest';
import type { ChannelToggle } from '@sirubot/utils/guildSettingsContract';
import { checkCommandChannel, commandChannelScope } from './commandChannelGate.ts';

const everywhere: ChannelToggle = { enabled: true, enabledChannelIds: [], disabledChannelIds: [] };
const onlyIn = (...ids: string[]): ChannelToggle => ({ enabled: false, enabledChannelIds: ids, disabledChannelIds: [] });

describe('commandChannelScope', () => {
	it('음악 명령어는 음악 토글, 나머지는 일반 토글을 따라요', () => {
		expect(commandChannelScope('play')).toBe('musicCommands');
		expect(commandChannelScope('queue')).toBe('musicCommands');
		expect(commandChannelScope('weather')).toBe('commands');
		expect(commandChannelScope('custom-unknown')).toBe('commands');
	});

	it('관리 명령어, 개발 명령어, 도움말은 어디서나 써요', () => {
		expect(commandChannelScope('settings')).toBeNull();
		expect(commandChannelScope('purge')).toBeNull();
		expect(commandChannelScope('dev')).toBeNull();
		expect(commandChannelScope('help')).toBeNull();
	});
});

describe('checkCommandChannel', () => {
	it('기본값이 켜져 있으면 따로 끈 채널만 막아요', () => {
		expect(checkCommandChannel({ scope: 'commands', toggle: everywhere, channelId: 'a', panelChannelId: null })).toEqual({ allowed: true });
		const blocked = checkCommandChannel({
			scope: 'commands',
			toggle: { ...everywhere, disabledChannelIds: ['a'] },
			channelId: 'a',
			panelChannelId: null
		});
		expect(blocked).toEqual({ allowed: false, message: '이 채널에서는 명령어를 쓸 수 없어요.' });
	});

	it('한 채널로 제한하면 그 채널을 알려 줘요', () => {
		expect(checkCommandChannel({ scope: 'musicCommands', toggle: onlyIn('m'), channelId: 'm', panelChannelId: null })).toEqual({ allowed: true });
		expect(checkCommandChannel({ scope: 'musicCommands', toggle: onlyIn('m'), channelId: 'x', panelChannelId: null })).toEqual({
			allowed: false,
			message: '음악 명령어는 <#m> 채널에서만 쓸 수 있어요.'
		});
	});

	it('패널 채널에서는 음악 명령어를 항상 허용하고 안내에도 넣어요', () => {
		expect(checkCommandChannel({ scope: 'musicCommands', toggle: onlyIn('m'), channelId: 'p', panelChannelId: 'p' })).toEqual({ allowed: true });
		expect(checkCommandChannel({ scope: 'musicCommands', toggle: onlyIn('m'), channelId: 'x', panelChannelId: 'p' })).toEqual({
			allowed: false,
			message: '음악 명령어는 <#m>, <#p> 채널에서만 쓸 수 있어요.'
		});
		expect(checkCommandChannel({ scope: 'commands', toggle: onlyIn('c'), channelId: 'p', panelChannelId: 'p' }).allowed).toBe(false);
	});

	it('허용된 채널이 하나도 없으면 관리자에게 알리라고 해요', () => {
		expect(checkCommandChannel({ scope: 'commands', toggle: onlyIn(), channelId: 'x', panelChannelId: null })).toEqual({
			allowed: false,
			message: '명령어를 쓸 수 있는 채널이 없어요. 서버 관리자에게 알려 주세요.'
		});
	});
});
