import { Collection } from 'discord.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeTestConfig } from '../../lib/config.testing.ts';
import { setConfigForTesting } from '../../lib/config.ts';
import type { TtsVoice } from '../../features/tts/index.ts';

const OWNER = '100000000000000001';
const STRANGER = '100000000000000002';

const mocks = vi.hoisted(() => ({
	confirm: vi.fn(),
	evaluated: vi.fn(),
	emojis: { list: vi.fn(), countMissing: vi.fn(), sync: vi.fn(), forceReupload: vi.fn() },
	tts: { isEnabled: vi.fn(), listClones: vi.fn(), deleteVoice: vi.fn() },
	dataApi: { renderWrappedCard: vi.fn() },
	logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
	container: {} as Record<string, unknown>
}));
vi.mock('../../lib/confirmation.ts', () => ({ confirm: mocks.confirm }));
vi.mock('@sapphire/decorators', () => ({ ApplyOptions: () => (target: unknown) => target }));
vi.mock('@sapphire/framework', () => ({
	InteractionHandler: class {
		public container = mocks.container;
		public some = (value?: unknown) => ({ isSome: () => true, unwrap: () => value });
		public none = () => ({ isSome: () => false });
	},
	InteractionHandlerTypes: { MessageComponent: 'component', ModalSubmit: 'modal' },
	UserError: class extends Error {},
	container: mocks.container
}));

import { developerId, evalId } from '../customIds.ts';
import { openDeveloperMenu } from '../developer/developerMenu.ts';
import { DeveloperMenuHandler } from './developerMenu.ts';
import { EvalModalHandler } from './evalModal.ts';

type ParsedId = Parameters<DeveloperMenuHandler['run']>[1];

const voice = (id: string, ownerUserId: string): TtsVoice => ({
	id,
	name: `음성 ${id}`,
	backend: 'qwen',
	languages: ['ko'],
	kind: 'clone',
	available: true,
	credit: null,
	previewUrl: null,
	ttftP50Ms: null,
	visibility: 'private',
	ownerUserId
});

function press(id: ParsedId, { userId = OWNER, values = [] as string[] } = {}) {
	const interaction = {
		user: { id: userId, displayName: '주인', displayAvatarURL: () => 'https://cdn.invalid/a.png' },
		guildId: '200000000000000001',
		values,
		deferUpdate: vi.fn(),
		update: vi.fn(async (_payload: { components: { toJSON(): unknown }[] }) => undefined),
		editReply: vi.fn(async (_payload: { components: { toJSON(): unknown }[] }) => undefined),
		followUp: vi.fn(),
		showModal: vi.fn()
	};
	const handler = new (DeveloperMenuHandler as unknown as new () => DeveloperMenuHandler)();
	const shown = () => JSON.stringify(interaction.editReply.mock.lastCall![0].components[0]!.toJSON());
	return { interaction, shown, run: () => handler.run(interaction as never, id) };
}

const PRESSES: { [A in ParsedId['action']]: Omit<Extract<ParsedId, { action: A }>, 'action'> } = {
	menu: {},
	reload: {},
	eval: {},
	emojis: {},
	emojiList: { page: 0 },
	emojiSync: {},
	emojiReupload: {},
	emojiReuploadConfirm: {},
	wrapped: { period: 'month', scope: 'all' },
	wrappedPeriod: { scope: 'all' },
	wrappedScope: { period: 'month' },
	wrappedCreate: { period: 'month', scope: 'all' },
	voices: { page: 0 },
	voiceDelete: { page: 0 }
};
const EVERY_PRESS = Object.entries(PRESSES).map(([action, fields]) => ({ action, ...fields }) as ParsedId);

const reload = vi.fn();

beforeEach(() => {
	vi.clearAllMocks();
	setConfigForTesting(makeTestConfig({ OWNERS: OWNER }));
	mocks.emojis.list.mockResolvedValue([{ id: '300000000000000001', name: 'tools' }]);
	mocks.emojis.countMissing.mockResolvedValue(3);
	mocks.emojis.sync.mockResolvedValue({ created: 3, failed: 0 });
	mocks.emojis.forceReupload.mockResolvedValue({ created: 5, failed: 1 });
	mocks.tts.isEnabled.mockReturnValue(true);
	mocks.tts.listClones.mockResolvedValue([voice('clone:a', STRANGER), voice('clone:b', OWNER)]);
	mocks.confirm.mockResolvedValue({ confirmed: true, finish: vi.fn() });
	mocks.dataApi.renderWrappedCard.mockResolvedValue(Buffer.from('png'));
	const commands = Object.assign(new Collection([['ping', { location: { name: 'ping', virtual: false }, reload }]]), { name: 'commands' });
	Object.assign(mocks.container, {
		logger: mocks.logger,
		appEmojiManager: mocks.emojis,
		ttsService: mocks.tts,
		dataApi: mocks.dataApi,
		stores: new Collection([['commands', commands]]),
		audio: { nodeManager: { nodes: new Collection() }, players: new Collection() },
		client: {
			ws: { shards: new Collection([[0, { id: 0, status: 0, ping: 41 }]]) },
			guilds: { cache: new Collection([['g', { shardId: 0 }]]) },
			options: { shardCount: 1 }
		}
	});
});

describe('봇 소유자 확인', () => {
	it.each(EVERY_PRESS)('소유자가 아니면 $action 을 하지 않아요', async (id) => {
		const { interaction, run } = press(id, { userId: STRANGER, values: ['clone:a'] });
		await expect(run()).rejects.toMatchObject({ kind: 'forbidden', ephemeral: true });
		for (const used of [interaction.deferUpdate, interaction.update, interaction.editReply, interaction.followUp, interaction.showModal])
			expect(used).not.toHaveBeenCalled();
		for (const service of [mocks.emojis, mocks.tts, mocks.dataApi]) {
			for (const method of Object.values(service)) expect(method).not.toHaveBeenCalled();
		}
		expect(reload).not.toHaveBeenCalled();
	});

	it('명령에서 여는 함수도 스스로 확인해요', async () => {
		const { interaction } = press({ action: 'menu' }, { userId: STRANGER });
		await expect(openDeveloperMenu(interaction as never)).rejects.toMatchObject({ kind: 'forbidden' });
		expect(interaction.editReply).not.toHaveBeenCalled();
	});

	it('확인창을 띄운 사이 소유자에서 빠지면 음성을 지우지 않아요', async () => {
		mocks.confirm.mockImplementation(async () => {
			setConfigForTesting(makeTestConfig({ OWNERS: STRANGER }));
			return { confirmed: true, finish: vi.fn() };
		});
		await press({ action: 'voiceDelete', page: 0 }, { values: ['clone:a'] }).run();
		expect(mocks.tts.deleteVoice).not.toHaveBeenCalled();
	});
});

describe('코드 실행', () => {
	function submit(userId: string, fromMessage: boolean, code = 'globalThis.__evaluated("실행")') {
		const interaction = {
			customId: evalId.encode('modal'),
			user: { id: userId },
			fields: { getTextInputValue: () => code },
			isFromMessage: () => fromMessage,
			deferUpdate: vi.fn(),
			deferReply: vi.fn(),
			editReply: vi.fn(async (_payload: { components: { toJSON(): unknown }[] }) => undefined)
		};
		const handler = new (EvalModalHandler as unknown as new () => EvalModalHandler)();
		return { interaction, run: () => handler.run(interaction as never) };
	}

	beforeEach(() => Object.assign(globalThis, { __evaluated: mocks.evaluated }));

	it('소유자가 아니면 입력창을 보내도 실행하지 않아요', async () => {
		const { interaction, run } = submit(STRANGER, true);
		await expect(run()).rejects.toMatchObject({ kind: 'forbidden' });
		expect(mocks.evaluated).not.toHaveBeenCalled();
		expect(interaction.editReply).not.toHaveBeenCalled();
	});

	it('메뉴에서 열면 그 화면을 바꾸고, 명령으로 열면 나만 보이게 답해요', async () => {
		const menu = submit(OWNER, true);
		await menu.run();
		expect(mocks.evaluated).toHaveBeenCalledExactlyOnceWith('실행');
		expect(menu.interaction.deferUpdate).toHaveBeenCalledOnce();
		expect(menu.interaction.deferReply).not.toHaveBeenCalled();

		const command = submit(OWNER, false);
		await command.run();
		expect(command.interaction.deferReply).toHaveBeenCalledOnce();
		expect(command.interaction.deferUpdate).not.toHaveBeenCalled();
	});

	it('코드와 결과가 길어도 메시지 한도를 넘지 않고, 메뉴로 돌아갈 수 있어요', async () => {
		const { interaction, run } = submit(OWNER, true, `"\`\`\`".repeat(3000) // ${'x'.repeat(3900)}`);
		await run();
		const view = interaction.editReply.mock.lastCall![0].components[0]!.toJSON() as { components: { content?: string }[] };
		expect(view.components[0]!.content!.length).toBeLessThanOrEqual(4000);
		expect(view.components[0]!.content!.match(/```/g)).toHaveLength(4);
		expect(JSON.stringify(view)).toContain(developerId.encode('menu'));
	});

	it('버튼은 다른 일을 하기 전에 입력창부터 열어요', async () => {
		const { interaction, run } = press({ action: 'eval' });
		await run();
		expect(interaction.showModal).toHaveBeenCalledOnce();
		expect(interaction.deferUpdate).not.toHaveBeenCalled();
	});
});

describe('개발자 메뉴', () => {
	it('샤드와 이모지 수를 보여주고, 낭독이 꺼져 있으면 음성 관리 버튼을 빼요', async () => {
		const on = press({ action: 'menu' });
		await on.run();
		expect(on.shown()).toContain('앱 이모지 1개');
		expect(on.shown()).toContain('**샤드 0**, 서버 1개, 41ms');
		expect(on.shown()).toContain(developerId.encode('voices', { page: 0 }));

		mocks.tts.isEnabled.mockReturnValue(false);
		const off = press({ action: 'menu' });
		await off.run();
		expect(off.shown()).not.toContain(developerId.encode('voices', { page: 0 }));
	});

	it('이모지를 못 읽어도 메뉴는 열려요', async () => {
		mocks.emojis.list.mockRejectedValue(new Error('api down'));
		const { run, shown } = press({ action: 'menu' });
		await run();
		expect(shown()).toContain('개발자 메뉴');
	});

	it('전부 다시 올리기는 확인 버튼을 눌러야 시작해요', async () => {
		const ask = press({ action: 'emojiReupload' });
		await ask.run();
		expect(mocks.emojis.forceReupload).not.toHaveBeenCalled();
		expect(ask.shown()).toContain(developerId.encode('emojiReuploadConfirm'));

		const confirmed = press({ action: 'emojiReuploadConfirm' });
		await confirmed.run();
		expect(mocks.emojis.forceReupload).toHaveBeenCalledOnce();
		expect(confirmed.shown()).toContain('1개는 올리지 못했어요');
	});

	it.each<ParsedId>([
		{ action: 'reload' },
		{ action: 'emojiSync' },
		{ action: 'emojiReuploadConfirm' },
		{ action: 'wrappedCreate', period: 'month', scope: 'all' }
	])('$action 은 버튼 없는 화면으로 첫 응답을 한 뒤에 시작해요', async (id) => {
		const { interaction, run } = press(id);
		const slowWork = [reload, mocks.emojis.sync, mocks.emojis.forceReupload, mocks.dataApi.renderWrappedCard];
		interaction.update.mockImplementation(async ({ components }) => {
			expect(JSON.stringify(components[0]!.toJSON())).not.toContain('custom_id');
			for (const work of slowWork) expect(work).not.toHaveBeenCalled();
		});
		await run();
		expect(interaction.update).toHaveBeenCalledOnce();
		expect(interaction.deferUpdate).not.toHaveBeenCalled();
		expect(slowWork.filter((work) => work.mock.calls.length > 0)).toHaveLength(1);
	});

	it('실패하면 이유와 메뉴로 돌아가는 버튼을 보여줘요', async () => {
		mocks.emojis.sync.mockResolvedValue(null);
		const { run, shown } = press({ action: 'emojiSync' });
		await run();
		expect(shown()).toContain('명령어를 실행하지 못했어요');
		expect(shown()).toContain(developerId.encode('menu'));
	});

	it('고른 기간과 범위로 카드를 만들어 채널에 올려요', async () => {
		const picked = press({ action: 'wrappedPeriod', scope: 'guild' }, { values: ['year'] });
		await picked.run();
		expect(picked.shown()).toContain(developerId.encode('wrappedCreate', { period: 'year', scope: 'guild' }));

		const { interaction, run } = press({ action: 'wrappedCreate', period: 'year', scope: 'guild' });
		await run();
		expect(mocks.dataApi.renderWrappedCard).toHaveBeenCalledWith(
			expect.objectContaining({ period: 'year', guildId: interaction.guildId, userId: OWNER })
		);
		expect(interaction.followUp.mock.calls[0]![0]).not.toHaveProperty('flags');
	});
});

describe('복제 음성 관리', () => {
	it('남이 만든 음성을 확인받고 운영자 권한으로 지워요', async () => {
		const { interaction, run, shown } = press({ action: 'voiceDelete', page: 0 }, { values: ['clone:a'] });
		await run();
		expect(mocks.confirm).toHaveBeenCalledExactlyOnceWith(interaction, expect.anything());
		expect(mocks.tts.deleteVoice).toHaveBeenCalledExactlyOnceWith('clone:a', { requesterUserId: OWNER, isAdmin: true });
		expect(shown()).toContain('복제 음성을 지웠어요');
	});

	it('답을 기다리는 동안에는 메뉴를 다시 그리지 않아요', async () => {
		let answer!: (result: { confirmed: false; reason: 'timeout' }) => void;
		mocks.confirm.mockReturnValue(new Promise((resolve) => (answer = resolve)));
		const { interaction, run } = press({ action: 'voiceDelete', page: 0 }, { values: ['clone:a'] });
		const running = run();
		await vi.waitFor(() => expect(mocks.confirm).toHaveBeenCalledOnce());
		expect(interaction.editReply).not.toHaveBeenCalled();
		answer({ confirmed: false, reason: 'timeout' });
		await running;
		expect(interaction.editReply).toHaveBeenCalledOnce();
		expect(interaction.followUp).not.toHaveBeenCalled();
	});

	it('지우지 못하면 목록에 이유를 보여줘요', async () => {
		mocks.tts.deleteVoice.mockRejectedValue(new Error('api down'));
		const { run, shown } = press({ action: 'voiceDelete', page: 0 }, { values: ['clone:a'] });
		await run();
		expect(shown()).not.toContain('복제 음성을 지웠어요');
		expect(shown()).toContain('복제 음성 관리 (2)');
	});

	it('취소하면 지우지 않고 목록으로 돌아가요', async () => {
		mocks.confirm.mockResolvedValue({ confirmed: false, reason: 'cancelled' });
		const { run, shown } = press({ action: 'voiceDelete', page: 0 }, { values: ['clone:a'] });
		await run();
		expect(mocks.tts.deleteVoice).not.toHaveBeenCalled();
		expect(shown()).toContain('복제 음성 관리 (2)');
	});

	it('이미 지운 음성이면 묻지 않아요', async () => {
		await press({ action: 'voiceDelete', page: 0 }, { values: ['clone:gone'] }).run();
		expect(mocks.confirm).not.toHaveBeenCalled();
	});

	it('마지막 쪽이 비면 앞쪽을 보여주고, 한 메시지의 버튼 ID가 겹치지 않아요', async () => {
		mocks.tts.listClones.mockResolvedValue(Array.from({ length: 21 }, (_, index) => voice(`clone:${index}`, STRANGER)));
		for (const page of [0, 1, 2, 9]) {
			const { run, shown } = press({ action: 'voices', page });
			await run();
			expect(shown()).toContain(`${Math.min(page, 2) + 1}/3쪽`);
			const ids = [...shown().matchAll(/"custom_id":"([^"]+)"/g)].map((match) => match[1]);
			expect(new Set(ids).size).toBe(ids.length);
		}
	});
});
