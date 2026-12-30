import { describe, expect, it } from 'vitest';
import { GUILD_MIRROR_SHARD_COUNT_KEY, guildMirrorBucketKey, guildShardId } from './guildMirror.ts';

describe('guild mirror keys', () => {
	it('배포 중에도 두 앱이 같은 키를 써야 해서 문자열을 고정해요', () => {
		expect(GUILD_MIRROR_SHARD_COUNT_KEY).toBe('sirubot:guild-mirror:shard-count');
		expect(guildMirrorBucketKey(4, 2, 'channels')).toBe('sirubot:guild-mirror:4:2:channels');
	});

	it('디스코드 공식대로 길드의 샤드를 계산해요', () => {
		const guildId = String((7n << 22n) + 5n);
		expect(guildShardId(guildId, 4)).toBe(3);
		expect(guildShardId(guildId, 1)).toBe(0);
	});
});
