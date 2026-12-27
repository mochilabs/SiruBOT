import { MessageFlags } from 'discord.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { profileId } from '../../../lib/screenIds.ts';
import { ScreenTurns } from '../../../lib/screenTurns.ts';

const mocks = vi.hoisted(() => ({
	fetchOhaasaKo: vi.fn(),
	container: {
		logger: { warn: vi.fn() },
		userProfile: { getProfile: vi.fn() },
		dataApi: { renderOhaasaCard: vi.fn(), renderOhaasaTopCard: vi.fn() },
		guildService: { getGuild: vi.fn() },
		screenTurns: null as unknown
	}
}));
vi.mock('@sapphire/framework', () => ({ container: mocks.container, UserError: class extends Error {} }));
vi.mock('../../../services/dataApiClient.ts', () => ({ fetchOhaasaKo: mocks.fetchOhaasaKo }));

import { fortuneId } from './customIds.ts';
import { openFortune, sharedFortune } from './fortunePanel.ts';

const ME = '111111111111111111';
const sign = (zodiacCode: string, ko: string, rank: number) => ({
	zodiacCode,
	rank,
	zodiac: { ko, jp: '', en: '' },
	content: `${ko} 이야기`,
	lucky: '코코아'
});
const surface = () => ({ user: { id: ME }, guildId: 'guild', deferReply: vi.fn(), editReply: vi.fn() });
const shown = (interaction: ReturnType<typeof surface>) => JSON.stringify(interaction.editReply.mock.lastCall![0].components[0].toJSON());

beforeEach(() => {
	mocks.container.screenTurns = new ScreenTurns();
	mocks.fetchOhaasaKo.mockResolvedValue({
		date: '20261223',
		source: 'ohaasa',
		horoscopes: [sign('01', '양자리', 1), sign('12', '물고기자리', 2), sign('02', '황소자리', 3)]
	});
	mocks.container.userProfile.getProfile.mockResolvedValue(null);
	mocks.container.dataApi.renderOhaasaCard.mockRejectedValue(new Error('down'));
	mocks.container.dataApi.renderOhaasaTopCard.mockRejectedValue(new Error('down'));
	mocks.container.guildService.getGuild.mockResolvedValue({ disabledModules: [] });
});

describe('오늘의 운세', () => {
	it('생일이 없으면 TOP 3과 생일 등록 버튼을 나만 보게 열어요', async () => {
		const interaction = surface();
		await openFortune(interaction as never);
		expect(interaction.deferReply).toHaveBeenCalledWith({ flags: [MessageFlags.Ephemeral] });
		expect(shown(interaction)).toContain('TOP 3 (12월 23일)');
		expect(shown(interaction)).toContain(profileId.encode('birthday', { from: 'fortune' }));
	});

	it('생일이 있으면 내 별자리를 보여주고 생일 등록은 숨겨요', async () => {
		mocks.container.userProfile.getProfile.mockResolvedValue({ birthMonth: 3, birthDay: 14 });
		const interaction = surface();
		await openFortune(interaction as never);
		expect(shown(interaction)).toContain('2위, 물고기자리');
		expect(shown(interaction)).not.toContain('생일 등록');
		expect(shown(interaction)).toContain(fortuneId.encode('share', { pick: '12' }));
	});

	it('고른 별자리가 생일보다 먼저예요', async () => {
		mocks.container.userProfile.getProfile.mockResolvedValue({ birthMonth: 3, birthDay: 14 });
		const interaction = surface();
		await openFortune(interaction as never, 'top');
		expect(shown(interaction)).toContain('TOP 3 (12월 23일)');
	});

	it('채널에 올린 운세에는 나도 볼래요 버튼만 있어요', async () => {
		const message = await sharedFortune(ME, '12');
		const json = JSON.stringify(message.components[0]!.toJSON());
		expect(json).toContain(`<@${ME}> 님이 보여줬어요.`);
		expect(json).toContain(fortuneId.encode('open'));
		expect(json).not.toContain(fortuneId.encode('pick'));
	});
});
