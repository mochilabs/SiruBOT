import { TRAP_SWEEP_MS } from '@sirubot/utils/security';
import type { GuildMember, User } from 'discord.js';
import { describe, expect, it } from 'vitest';
import { createCacheSweepers } from './cacheSweepers.ts';

const client = { user: { id: 'bot' } };

function member(id: string, guildId = 'quiet', channelId: string | null = null) {
	const voiceStates = { cache: new Map(channelId ? [[id, { channelId }]] : []) };
	return { id, client, guild: { id: guildId, voiceStates } } as unknown as GuildMember;
}

const sweepers = createCacheSweepers({ hasPlayer: (guildId) => guildId === 'playing', getCachedMemberIds: () => ['member'] });

describe('createCacheSweepers', () => {
	it('봇, 음성 채널에 있는 멤버, 재생 중인 서버의 멤버는 남기고 나머지만 비워요', () => {
		const sweep = sweepers.guildMembers!.filter()!;
		const run = (target: GuildMember) => sweep(target, target.id, undefined as never);
		expect(run(member('idle'))).toBe(true);
		expect(run(member('bot'))).toBe(false);
		expect(run(member('talking', 'quiet', 'voice'))).toBe(false);
		expect(run(member('idle', 'playing'))).toBe(false);
	});

	it('캐시에 남은 멤버의 유저는 비우지 않아요', () => {
		const sweep = sweepers.users!.filter()!;
		const run = (id: string) => sweep({ id, client } as unknown as User, id, undefined as never);
		expect(run('stranger')).toBe(true);
		expect(run('member')).toBe(false);
		expect(run('bot')).toBe(false);
	});

	it('함정 채널이 지울 메시지는 그 기간만큼 남겨요', () => {
		expect((sweepers.messages as { lifetime: number }).lifetime * 1000).toBeGreaterThanOrEqual(TRAP_SWEEP_MS);
	});
});
