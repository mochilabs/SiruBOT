import { describe, expect, it } from 'vitest';
import {
	CHANNEL_TOGGLE_DEFAULT_ENABLED,
	CHANNEL_TOGGLE_FEATURES,
	channelToggleColumns,
	channelToggleOverlap,
	mergeChannelToggleColumns,
	mergeChannelTogglePatch,
	channelToggleValue,
	defaultChannelToggle,
	isChannelToggleActiveAnywhere,
	normalizeChannelToggle,
	readChannelToggle,
	resolveChannelToggle,
	restoreChannelToggleDefault,
	setChannelToggleDefault,
	setChannelToggleValue,
	type ChannelToggle
} from './guildSettingsContract.ts';

const toggle = (enabled: boolean, on: string[] = [], off: string[] = []): ChannelToggle => ({
	enabled,
	enabledChannelIds: on,
	disabledChannelIds: off
});

describe('resolveChannelToggle', () => {
	it('채널 값이 없으면 서버 기본값을 따라요', () => {
		expect(resolveChannelToggle(toggle(true), 'new')).toBe(true);
		expect(resolveChannelToggle(toggle(false), 'new')).toBe(false);
	});

	it('채널 값은 기본값과 상관없이 그대로 적용돼요', () => {
		expect(resolveChannelToggle(toggle(true, [], ['a']), 'a')).toBe(false);
		expect(resolveChannelToggle(toggle(false, ['a']), 'a')).toBe(true);
		expect(resolveChannelToggle(toggle(true, ['a']), 'a')).toBe(true);
		expect(resolveChannelToggle(toggle(false, [], ['a']), 'a')).toBe(false);
	});

	it('두 목록에 같은 채널이 있으면 꺼짐으로 봐요', () => {
		expect(resolveChannelToggle(toggle(true, ['a'], ['a']), 'a')).toBe(false);
		expect(channelToggleValue(toggle(true, ['a'], ['a']), 'a')).toBe(false);
	});
});

describe('setChannelToggleValue', () => {
	it('한 채널을 꺼도 기본값과 다른 채널 값은 바뀌지 않아요', () => {
		const before = toggle(true, ['b'], ['c']);
		const after = setChannelToggleValue(before, 'a', false);
		expect(after).toEqual(toggle(true, ['b'], ['c', 'a']));
		for (const id of ['b', 'c', 'new']) {
			expect(resolveChannelToggle(after, id)).toBe(resolveChannelToggle(before, id));
		}
		expect(resolveChannelToggle(after, 'a')).toBe(false);
	});

	it('켜기와 끄기는 그 채널을 반대 목록에서 옮겨요', () => {
		expect(setChannelToggleValue(toggle(false, [], ['a']), 'a', true)).toEqual(toggle(false, ['a'], []));
		expect(setChannelToggleValue(toggle(false, ['a']), 'a', false)).toEqual(toggle(false, [], ['a']));
	});

	it('기본값과 같은 값도 명시적으로 기록해요', () => {
		expect(setChannelToggleValue(toggle(true), 'a', true)).toEqual(toggle(true, ['a'], []));
	});

	it('null은 채널 값을 지워 기본값을 따르게 해요', () => {
		expect(setChannelToggleValue(toggle(true, ['a', 'b'], ['c']), 'a', null)).toEqual(toggle(true, ['b'], ['c']));
		expect(setChannelToggleValue(toggle(true, [], ['c']), 'c', null)).toEqual(toggle(true, [], []));
	});

	it('같은 채널을 여러 번 켜도 중복되지 않아요', () => {
		expect(setChannelToggleValue(toggle(false, ['a']), 'a', true)).toEqual(toggle(false, ['a'], []));
	});
});

describe('setChannelToggleDefault', () => {
	it('기본값을 켜면 켜짐 값만 정리하고 꺼짐 값은 남겨요', () => {
		expect(setChannelToggleDefault(toggle(false, ['a', 'b'], ['c']), true)).toEqual(toggle(true, [], ['c']));
	});

	it('기본값을 끄면 꺼짐 값만 정리하고 켜짐 값은 남겨요', () => {
		expect(setChannelToggleDefault(toggle(true, ['a'], ['c', 'd']), false)).toEqual(toggle(false, ['a'], []));
	});

	it('채널 값의 의미는 기본값을 바꿔도 그대로예요', () => {
		const before = toggle(false, ['a'], ['b']);
		const after = setChannelToggleDefault(before, true);
		expect(resolveChannelToggle(after, 'a')).toBe(true);
		expect(resolveChannelToggle(after, 'b')).toBe(false);
	});
});

describe('restoreChannelToggleDefault', () => {
	it.each([toggle(false, ['a', 'b'], ['c']), toggle(true, ['a'], ['c', 'd'])])('기본값을 바꾸기 전과 똑같이 되돌려요 (%o)', (before) => {
		const after = setChannelToggleDefault(before, !before.enabled);
		expect(restoreChannelToggleDefault(after, before)).toEqual(before);
	});

	it('그 사이 바꾼 채널 값은 그대로 둬요', () => {
		const before = toggle(false, ['a', 'b'], []);
		expect(restoreChannelToggleDefault(toggle(true, [], ['a', 'x']), before)).toEqual(toggle(false, ['b'], ['a', 'x']));
	});
});

describe('isChannelToggleActiveAnywhere', () => {
	it('기본값이 켜져 있거나 켠 채널이 있으면 참이에요', () => {
		expect(isChannelToggleActiveAnywhere(toggle(true, [], ['a']))).toBe(true);
		expect(isChannelToggleActiveAnywhere(toggle(false, ['a']))).toBe(true);
		expect(isChannelToggleActiveAnywhere(toggle(false, [], ['a']))).toBe(false);
	});
});

describe('normalizeChannelToggle', () => {
	it('중복을 지우고 두 목록에 걸친 채널은 꺼짐 목록에만 남겨요', () => {
		expect(normalizeChannelToggle(toggle(true, ['a', 'a', 'b'], ['b', 'c', 'c']))).toEqual(toggle(true, ['a'], ['b', 'c']));
	});
});

describe('컬럼 매핑', () => {
	it('기능마다 기본값과 컬럼 이름을 고정해요', () => {
		expect(CHANNEL_TOGGLE_FEATURES).toEqual(['ai', 'tts', 'emojiEnlarge', 'quote', 'embedFix', 'flight', 'musicCommands', 'commands']);
		expect(CHANNEL_TOGGLE_DEFAULT_ENABLED).toEqual({
			ai: true,
			tts: false,
			emojiEnlarge: false,
			quote: false,
			embedFix: false,
			flight: false,
			musicCommands: true,
			commands: true
		});
		expect(defaultChannelToggle('ai')).toEqual(toggle(true));
	});

	it('읽기와 쓰기가 서로 맞아요', () => {
		const columns = channelToggleColumns('quote', toggle(false, ['a', 'a'], ['b']));
		expect(columns).toEqual({ quoteEnabled: false, quoteEnabledChannelIds: ['a'], quoteDisabledChannelIds: ['b'] });
		expect(readChannelToggle(columns, 'quote')).toEqual(toggle(false, ['a'], ['b']));

		const flightCols = channelToggleColumns('flight', toggle(true, [], ['c']));
		expect(flightCols).toEqual({ flightEnabled: true, flightEnabledChannelIds: [], flightDisabledChannelIds: ['c'] });
		expect(readChannelToggle(flightCols, 'flight')).toEqual(toggle(true, [], ['c']));
	});
});

describe('mergeChannelTogglePatch', () => {
	it('주지 않은 값은 저장된 값을 유지해요', () => {
		expect(mergeChannelTogglePatch(toggle(true, ['a'], ['b']), { enabled: false })).toEqual(toggle(false, ['a'], ['b']));
	});

	it('한 목록으로 옮긴 채널은 저장된 다른 목록에서 빠져요', () => {
		expect(mergeChannelTogglePatch(toggle(true, [], ['a', 'b']), { enabledChannelIds: ['a'] })).toEqual(toggle(true, ['a'], ['b']));
		expect(mergeChannelTogglePatch(toggle(false, ['a', 'b']), { disabledChannelIds: ['b'] })).toEqual(toggle(false, ['a'], ['b']));
	});

	it('겹치는 채널을 찾아요', () => {
		expect(channelToggleOverlap(['a', 'b', 'b'], ['b', 'c'])).toEqual(['b']);
		expect(channelToggleOverlap(['a'], ['c'])).toEqual([]);
	});
});

describe('mergeChannelToggleColumns', () => {
	it('컬럼이 하나라도 들어온 기능만 세 컬럼을 모두 채워요', () => {
		const stored = { quoteEnabled: true, quoteEnabledChannelIds: [], quoteDisabledChannelIds: ['a', 'b'] };
		expect(mergeChannelToggleColumns(stored, { volume: 10, quoteEnabledChannelIds: ['a'] })).toEqual({
			volume: 10,
			quoteEnabled: true,
			quoteEnabledChannelIds: ['a'],
			quoteDisabledChannelIds: ['b']
		});
	});

	it('저장된 행이 없으면 기능의 기본값 위에 합쳐요', () => {
		expect(mergeChannelToggleColumns(null, { aiDisabledChannelIds: ['x'] })).toEqual({
			aiEnabled: true,
			aiEnabledChannelIds: [],
			aiDisabledChannelIds: ['x']
		});
	});
});
