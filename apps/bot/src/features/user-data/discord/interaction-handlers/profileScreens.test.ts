import { MessageFlags } from 'discord.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppError } from '../../../../lib/appError.ts';
import { ScreenTurns } from '../../../../lib/screenTurns.ts';
import { profileId } from '../../../../lib/screenIds.ts';

const mocks = vi.hoisted(() => {
	const container = {
		userProfile: {
			getProfile: vi.fn(),
			buildCardData: vi.fn(),
			setBirthday: vi.fn(),
			clearBirthday: vi.fn(),
			setIntro: vi.fn(),
			clearIntro: vi.fn()
		},
		birthday: { isOptedIn: vi.fn(), setOptIn: vi.fn() },
		dataApi: { renderProfileCard: vi.fn() },
		guildService: { getGuild: vi.fn() },
		screenTurns: null as unknown
	};
	return { container, showFortune: vi.fn() };
});
vi.mock('@sapphire/framework', () => ({
	InteractionHandler: class {
		public container = mocks.container;
		public some = (value: unknown) => ({ some: value });
		public none = () => null;
	},
	InteractionHandlerTypes: { MessageComponent: 'component', ModalSubmit: 'modal' },
	container: mocks.container
}));
vi.mock('../../../games/index.ts', () => ({
	showFortune: mocks.showFortune,
	getZodiacFromDate: () => '12',
	streakBadge: () => '',
	ZODIAC_MAP: { '12': { ko: '물고기자리', jp: 'うお座' } }
}));
vi.mock('../privacyPanel.ts', () => ({ showPrivacyPanel: vi.fn() }));

import { ProfileFormsHandler } from './profileForms.ts';
import { ProfileScreensHandler } from './profileScreens.ts';

const ME = '111111111111111111';
const OTHER = '222222222222222222';
const GUILD = '333333333333333333';
const user = (id: string) => ({
	id,
	username: 'siru',
	displayName: '시루',
	createdTimestamp: 0,
	displayAvatarURL: () => 'https://example.com/a.png',
	fetch: async () => Promise.reject(new Error('offline'))
});
const cardData = {
	isSelf: true,
	inGuild: true,
	birthMonth: 3,
	birthDay: 14,
	zodiacCode: '12',
	intro: '',
	playlistCount: 0,
	requestedCount: 0,
	listenMs: 0,
	listenSampled: false,
	recentTracks: [],
	topTracks: [],
	gameStats: { rpsWins: 0, rpsLosses: 0, rpsDraws: 0, rpsBestStreak: 0, guessBest: null },
	checkinStreak: 0
};

function surface(fields: Record<string, string> = {}, values: string[] = []) {
	return {
		customId: '',
		message: { id: 'message' },
		user: user(ME),
		guildId: GUILD,
		inCachedGuild: () => false,
		client: { users: { fetch: vi.fn(async (id: string) => user(id)) } },
		values,
		fields: { getTextInputValue: (id: string) => fields[id] ?? '' },
		deferUpdate: vi.fn(),
		deferReply: vi.fn(),
		editReply: vi.fn(),
		followUp: vi.fn(),
		showModal: vi.fn()
	};
}
const handler = <T>(Handler: unknown) => new (Handler as new () => T)();
async function press(customId: string, interaction = surface()) {
	interaction.customId = customId;
	await handler<ProfileScreensHandler>(ProfileScreensHandler).run(interaction as never, profileId.decode(customId)!);
	return interaction;
}
async function submit(customId: string, fields: Record<string, string>) {
	const interaction = surface(fields);
	await handler<ProfileFormsHandler>(ProfileFormsHandler).run(interaction as never, profileId.decode(customId) as never);
	return interaction;
}
const shown = (mock: ReturnType<typeof vi.fn>) => JSON.stringify(mock.mock.lastCall![0].components[0].toJSON());

beforeEach(() => {
	vi.resetAllMocks();
	mocks.container.screenTurns = new ScreenTurns();
	mocks.container.userProfile.getProfile.mockResolvedValue({ birthMonth: 3, birthDay: 14, intro: '노래 듣는 사람' });
	mocks.container.userProfile.buildCardData.mockResolvedValue(cardData);
	mocks.container.birthday.isOptedIn.mockResolvedValue(false);
	mocks.container.dataApi.renderProfileCard.mockResolvedValue(Buffer.from('png'));
	mocks.container.guildService.getGuild.mockResolvedValue({ disabledModules: [] });
});

describe('프로필 화면', () => {
	it('채널에서 누르면 누른 사람의 카드를 나만 보게 열어요', async () => {
		const interaction = await press(profileId.encode('open'));
		expect(interaction.deferReply).toHaveBeenCalledWith({ flags: [MessageFlags.Ephemeral] });
		expect(mocks.container.dataApi.renderProfileCard).toHaveBeenCalledWith(expect.objectContaining({ userId: ME, birthMonth: 3 }));
		for (const label of ['내 프로필 꾸미기', '아바타 크게 보기', '채널에 보여주기']) expect(shown(interaction.editReply)).toContain(label);
	});

	it('채널에 보여줄 때는 생일을 빼고, 보여준 사람을 멘션하되 알림은 보내지 않아요', async () => {
		const { followUp } = await press(profileId.encode('share', { userId: ME, style: 'aura' }));
		expect(mocks.container.dataApi.renderProfileCard).toHaveBeenCalledWith(
			expect.objectContaining({ preset: 'aura', birthMonth: null, birthDay: null })
		);
		expect(followUp.mock.lastCall![0]).toMatchObject({ flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } });
		expect(shown(followUp)).toContain(`<@${ME}> 님이 보여줬어요.`);
		expect(shown(followUp)).toContain(profileId.encode('open'));
	});

	it('그림을 못 그려도 공유한 글에 생일이 나오지 않아요', async () => {
		mocks.container.dataApi.renderProfileCard.mockRejectedValue(new Error('down'));
		const { followUp } = await press(profileId.encode('share', { userId: ME, style: 'dark' }));
		expect(shown(followUp)).not.toContain('3월 14일');
	});

	it('다른 사람 카드에는 꾸미기와 모양 메뉴가 없어요', async () => {
		const { editReply } = await press(profileId.encode('card', { userId: OTHER, style: 'ticket' }));
		expect(mocks.container.userProfile.buildCardData).toHaveBeenCalledWith(OTHER, ME, GUILD);
		expect(shown(editReply)).not.toContain('꾸미기');
		expect(shown(editReply)).not.toContain(profileId.encode('style'));
		expect(shown(editReply)).toContain(profileId.encode('share', { userId: OTHER, style: 'ticket' }));
	});

	it('고른 모양으로 다시 그리고, 공유 버튼도 그 모양을 따라가요', async () => {
		const { editReply } = await press(profileId.encode('style'), surface({}, ['light']));
		expect(mocks.container.dataApi.renderProfileCard).toHaveBeenCalledWith(expect.objectContaining({ preset: 'light' }));
		expect(shown(editReply)).toContain(profileId.encode('share', { userId: ME, style: 'light' }));
	});

	it('그림을 그리는 사이 다른 화면을 열면 늦게 끝난 그림이 덮지 않아요', async () => {
		const image = Promise.withResolvers<Buffer>();
		mocks.container.dataApi.renderProfileCard.mockReturnValueOnce(image.promise);
		const slow = surface({}, ['aura']);
		const drawing = press(profileId.encode('style'), slow);
		const { editReply } = await press(profileId.encode('manage'));
		image.resolve(Buffer.from('png'));
		await drawing;
		expect(shown(editReply)).toContain('내 프로필 관리');
		expect(slow.editReply).not.toHaveBeenCalled();
	});

	it('공유 버튼을 연달아 눌러도 채널에는 한 번만 올려요', async () => {
		const image = Promise.withResolvers<Buffer>();
		mocks.container.dataApi.renderProfileCard.mockReturnValueOnce(image.promise);
		const share = profileId.encode('share', { userId: ME, style: 'dark' });
		const first = surface();
		const sharing = press(share, first);
		const second = await press(share);
		image.resolve(Buffer.from('png'));
		await sharing;
		expect(first.followUp).toHaveBeenCalledOnce();
		expect(second.deferUpdate).toHaveBeenCalledOnce();
		expect(second.followUp).not.toHaveBeenCalled();
	});

	it('꺼 둔 유틸 기능의 아바타 버튼은 숨겨요', async () => {
		mocks.container.guildService.getGuild.mockResolvedValue({ disabledModules: ['utility'] });
		const { editReply } = await press(profileId.encode('open'));
		expect(shown(editReply)).not.toContain('아바타 크게 보기');
	});

	it('버튼에 적힌 대로 생일 축하를 바꾸고 나에게만 알려요', async () => {
		const { followUp } = await press(profileId.encode('announce', { next: 'on' }));
		expect(mocks.container.birthday.setOptIn).toHaveBeenCalledExactlyOnceWith(GUILD, ME, true);
		expect(followUp.mock.lastCall![0].flags).toContain(MessageFlags.Ephemeral);
	});

	it('관리 버튼은 다섯 개를 한 줄에 두고, 입력창은 지금 값을 채워 열어요', async () => {
		const { editReply } = await press(profileId.encode('manage'));
		const rows = editReply.mock.lastCall![0].components[0].toJSON().components.filter((part: { type: number }) => part.type === 1);
		expect(rows.map((row: { components: unknown[] }) => row.components.length)).toEqual([5]);

		const { showModal } = await press(profileId.encode('birthday', { from: 'manage' }));
		expect(JSON.stringify(showModal.mock.lastCall![0].toJSON())).toContain('"value":"14"');
		const intro = await press(profileId.encode('intro'));
		expect(JSON.stringify(intro.showModal.mock.lastCall![0].toJSON())).toContain('노래 듣는 사람');
	});
});

describe('프로필 입력창', () => {
	const form = (from: 'manage' | 'fortune') => profileId.encode('birthdayForm', { from });

	it('저장하면 연 화면으로 돌아가요', async () => {
		const manage = await submit(form('manage'), { month: '3', day: '14' });
		expect(mocks.container.userProfile.setBirthday).toHaveBeenCalledWith(ME, 3, 14);
		expect(shown(manage.editReply)).toContain('내 프로필 관리');

		const fortune = await submit(form('fortune'), { month: '3', day: '14' });
		expect(mocks.showFortune).toHaveBeenCalledExactlyOnceWith(fortune);
		expect(fortune.editReply).not.toHaveBeenCalled();
	});

	it('비워서 보내면 지워요', async () => {
		await submit(form('manage'), {});
		expect(mocks.container.userProfile.clearBirthday).toHaveBeenCalledWith(ME);
		await submit(profileId.encode('introForm'), { intro: '  ' });
		expect(mocks.container.userProfile.clearIntro).toHaveBeenCalledWith(ME);
	});

	it('없는 날짜는 저장하지 않고 이유를 알려요', async () => {
		await expect(submit(form('manage'), { month: '2', day: '30' })).rejects.toBeInstanceOf(AppError);
		expect(mocks.container.userProfile.setBirthday).not.toHaveBeenCalled();
	});

	it('입력창 핸들러는 버튼 id를 받지 않아요', () => {
		const forms = handler<ProfileFormsHandler>(ProfileFormsHandler);
		expect(forms.parse({ customId: profileId.encode('manage') } as never)).toBeNull();
		expect(forms.parse({ customId: form('manage') } as never)).not.toBeNull();
	});
});
