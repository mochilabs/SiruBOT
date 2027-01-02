import { ChannelType, ComponentType, GuildPremiumTier, type APIActionRowComponent, type APIButtonComponent, type Guild } from 'discord.js';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@sapphire/framework', () => ({ UserError: class UserError extends Error {}, container: {} }));

import { helpId } from '../customIds.ts';
import { botInfoView, countChannels, type BotInfo } from './botInfo.ts';
import { serverInfoView } from './server.ts';

const info: BotInfo = {
	guilds: 1204,
	uptime: '3일 4시간',
	version: '4.2.0',
	connection: ['모든 연결이 정상이에요.'],
	server: { members: 128, channels: 24, createdAt: Date.UTC(2023, 3, 2) },
	inviteUrl: 'https://discord.com/oauth2/authorize?client_id=1',
	dashboardUrl: 'https://siru.example',
	supportServerUrl: 'https://discord.gg/abc'
};

function rowsOf(view: ReturnType<typeof botInfoView>): APIButtonComponent[][] {
	const rows = view.toJSON().components.filter((c) => c.type === ComponentType.ActionRow) as APIActionRowComponent<APIButtonComponent>[];
	return rows.map((row) => row.components);
}
const labels = (buttons: APIButtonComponent[]) => buttons.map((button) => ('label' in button ? button.label : ''));

describe('봇 정보와 초대 화면', () => {
	it('봇, 연결, 이 서버를 한 화면에 담고 버튼은 한 줄이에요', () => {
		const text = JSON.stringify(botInfoView(info).toJSON());
		expect(text).toContain('서버 1,204개, 업타임 3일 4시간, 버전 4.2.0');
		expect(text).toContain('모든 연결이 정상이에요.');
		expect(text).toContain('멤버 128명, 채널 24개, 만든 날 <t:');
		expect(rowsOf(botInfoView(info)).map(labels)).toEqual([['초대하기', '지원 서버', '상태 페이지', '서버 자세히', '도움말로']]);
	});

	it('주소가 없거나 DM이면 그 버튼과 서버 소개를 빼요', () => {
		const view = botInfoView({ ...info, server: null, dashboardUrl: null, supportServerUrl: null });
		expect(rowsOf(view).map(labels)).toEqual([['초대하기', '도움말로']]);
		expect(JSON.stringify(view.toJSON())).not.toContain('이 서버');
	});

	it('채널 수에는 스레드와 카테고리를 넣지 않아요', () => {
		const types = [ChannelType.GuildText, ChannelType.GuildForum, ChannelType.GuildVoice, ChannelType.GuildCategory, ChannelType.PublicThread];
		expect(countChannels(types.map((type) => ({ type })))).toEqual({ text: 2, voice: 1, total: 3 });
	});
});

describe('서버 자세히 화면', () => {
	const cache = (size: number) => ({ cache: { size, values: () => [] } });
	const guild = {
		id: '200000000000000001',
		name: '시루네 *음악방*',
		ownerId: '100000000000000001',
		createdTimestamp: Date.UTC(2023, 3, 2),
		memberCount: 128,
		roles: { ...cache(12), highest: { id: '300000000000000001' } },
		channels: cache(0),
		emojis: cache(5),
		stickers: cache(1),
		premiumTier: GuildPremiumTier.Tier1,
		premiumSubscriptionCount: 9,
		verificationLevel: 1,
		mfaLevel: 1,
		explicitContentFilter: 2,
		preferredLocale: 'ko',
		afkChannelId: null,
		iconURL: () => 'https://cdn.example/icon.png',
		bannerURL: () => null
	};

	it('소유자, 부스트, 보호 설정을 보여주고 봇 정보로 돌아가요', () => {
		const view = serverInfoView(guild as unknown as Guild);
		const text = JSON.stringify(view.toJSON());
		expect(text).toContain('<@100000000000000001>');
		expect(text).toContain('부스트 9개, 레벨 1, 다음 레벨까지 5개');
		expect(text).toContain('인증 낮음, 관리자 2단계 인증 필수');
		expect(text).not.toContain('잠수 채널');
		expect(text).not.toContain('·');
		const back = rowsOf(view)[0]![0] as { custom_id: string };
		expect(helpId.decode(back.custom_id)).toEqual({ action: 'info' });
	});
});
