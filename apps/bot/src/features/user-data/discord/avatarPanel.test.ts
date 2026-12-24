import { beforeEach, describe, expect, it, vi } from 'vitest';
import { profileId } from '../../../lib/screenIds.ts';
import { ScreenTurns } from '../../../lib/screenTurns.ts';

const mocks = vi.hoisted(() => ({ guildService: { getGuild: vi.fn() }, screenTurns: null as unknown }));
vi.mock('@sapphire/framework', () => ({ container: mocks }));

import { sharedAvatar, showAvatar } from './avatarPanel.ts';
import { avatarId } from './customIds.ts';

const ME = '111111111111111111';
const OTHER = '222222222222222222';
const target = { id: OTHER, displayName: '민지', displayAvatarURL: () => 'https://example.com/user.png' };

function surface(serverAvatar: string | null) {
	const member = { avatar: serverAvatar, displayAvatarURL: () => 'https://example.com/server.png' };
	return {
		user: { id: ME },
		guildId: 'guild',
		inCachedGuild: () => true,
		guild: { members: { cache: new Map([[OTHER, member]]) } },
		editReply: vi.fn()
	};
}
const text = (view: { toJSON(): unknown }) => JSON.stringify(view.toJSON());
const shown = (interaction: ReturnType<typeof surface>) => text(interaction.editReply.mock.lastCall![0].components[0]);

describe('아바타 크게 보기', () => {
	beforeEach(() => {
		mocks.screenTurns = new ScreenTurns();
		mocks.guildService.getGuild.mockResolvedValue({ disabledModules: [] });
	});

	it('서버 아바타가 있으면 두 그림을 오가고, 보던 카드 모양으로 돌아가요', async () => {
		const interaction = surface('hash');
		await showAvatar(interaction as never, target as never, { style: 'aura' });
		expect(shown(interaction)).toContain('user.png');
		expect(shown(interaction)).toContain(avatarId.encode('show', { userId: OTHER, kind: 'server', style: 'aura' }));
		expect(shown(interaction)).toContain(profileId.encode('card', { userId: OTHER, style: 'aura' }));

		await showAvatar(interaction as never, target as never, { kind: 'server', style: 'aura' });
		expect(shown(interaction)).toContain('server.png');
		expect(shown(interaction)).toContain(avatarId.encode('show', { userId: OTHER, kind: 'user', style: 'aura' }));
	});

	it('서버 아바타가 없으면 바꾸는 버튼 없이 이유를 알려요', async () => {
		const interaction = surface(null);
		await showAvatar(interaction as never, target as never, { kind: 'server' });
		expect(shown(interaction)).toContain('서버 아바타가 없어서');
		expect(shown(interaction)).not.toContain('avatar:v1:show');
	});

	it('커뮤니티 기능이 꺼져 있으면 프로필로 가는 버튼을 숨겨요', async () => {
		mocks.guildService.getGuild.mockResolvedValue({ disabledModules: ['community'] });
		const interaction = surface(null);
		await showAvatar(interaction as never, target as never);
		expect(shown(interaction)).not.toContain('프로필로');
	});

	it('채널에는 보던 그림을 올려요', async () => {
		const message = await sharedAvatar(surface('hash') as never, target as never, 'server');
		expect(text(message.components[0]!)).toContain('server.png');
		expect(message.allowedMentions).toEqual({ parse: [] });
	});
});
