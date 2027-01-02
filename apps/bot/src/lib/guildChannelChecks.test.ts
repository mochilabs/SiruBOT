import { ChannelType } from 'discord.js';
import { describe, expect, it } from 'vitest';
import { isHiddenFromEveryone, ownedChannelId } from './guildChannelChecks.ts';

const guild = { channels: { cache: new Map([['c', {}]]) } } as never;

const channel = (visible: boolean, extra: object = {}) =>
	({
		type: ChannelType.GuildText,
		guild: { roles: { everyone: {} } },
		isThread: () => false,
		permissionsFor: () => ({ has: () => visible }),
		...extra
	}) as never;

describe('ownedChannelId', () => {
	it('다른 서버의 채널과 모르는 채널은 버려요', () => {
		expect(ownedChannelId(guild, 'c')).toBe('c');
		expect(ownedChannelId(undefined, 'c')).toBeNull();
		expect(ownedChannelId(guild, 'missing')).toBeNull();
		expect(ownedChannelId(guild, null)).toBeNull();
	});
});

describe('isHiddenFromEveryone', () => {
	it('@everyone이 볼 수 있는지로 판단해요', () => {
		expect(isHiddenFromEveryone(channel(true))).toBe(false);
		expect(isHiddenFromEveryone(channel(false))).toBe(true);
	});

	it('공개 스레드는 부모를 따르고 비공개 스레드는 항상 숨겨진 것으로 봐요', () => {
		const thread = (type: ChannelType, parent: unknown) => channel(true, { type, isThread: () => true, parent });
		expect(isHiddenFromEveryone(thread(ChannelType.PublicThread, channel(true)))).toBe(false);
		expect(isHiddenFromEveryone(thread(ChannelType.PublicThread, channel(false)))).toBe(true);
		expect(isHiddenFromEveryone(thread(ChannelType.PublicThread, null))).toBe(true);
		expect(isHiddenFromEveryone(thread(ChannelType.PrivateThread, channel(true)))).toBe(true);
	});
});
