import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ScreenTurns } from '../../../../lib/screenTurns.ts';
import { TtsError } from '../../application/ttsService.ts';
import type { LabDesign, LabVoice } from '../../application/voiceLabClient.ts';

const mocks = vi.hoisted(() => ({ container: {} as Record<string, any> }));
vi.mock('@sapphire/framework', () => ({
	InteractionHandler: class {
		container = mocks.container;
		some = (value?: unknown) => ({ isSome: () => true, unwrap: () => value });
		none = () => ({ isSome: () => false });
	},
	container: mocks.container,
	InteractionHandlerTypes: { MessageComponent: 'message-component', ModalSubmit: 'modal-submit' }
}));
vi.mock('@sapphire/decorators', () => ({ ApplyOptions: () => (target: unknown) => target }));

import { voiceLabId } from '../customIds.ts';
import {
	labExpiredView,
	labForm,
	labListView,
	labNameForm,
	labPickView,
	labProblemView,
	labProgressView,
	labRemoveView,
	labRenameForm,
	labSavedView,
	labVoiceView
} from '../views/voiceLabView.ts';
import { VoiceLabFormsHandler } from './voiceLabForms.ts';
import { VoiceLabPressHandler } from './voiceLabPress.ts';

const KEY = '01ARZ3NDEKTSV4RRFFQ69G5FAV';
const DESIGN_ID = '01BRZ3NDEKTSV4RRFFQ69G5FAV';
const voice = { id: `lab:${KEY}`, key: KEY, name: '새벽 라디오', madeAt: new Date('2026-12-28T00:00:00Z'), available: true } as LabVoice;
const design = (status: LabDesign['status'], ...states: LabDesign['candidates'][number]['status'][]): LabDesign => ({
	id: DESIGN_ID,
	status,
	queuePosition: 0,
	expiresAt: 1_798_468_200,
	candidates: states.map((state, i) => ({ id: i + 1, status: state }))
});
const draft = { id: DESIGN_ID, day: '2026-12-29', description: '낮은 목소리', language: 'ko' };

const json = (view: unknown) => JSON.stringify(view);
const customIds = (view: unknown) => [...json(view).matchAll(/"custom_id":"([^"]+)"/g)].map((match) => match[1]!);
const ctx = {} as never;
const press = new VoiceLabPressHandler(ctx, ctx);
const forms = new VoiceLabFormsHandler(ctx, ctx);
const claims = (handler: object, customId: string) =>
	(handler as { parse(i: unknown): { isSome(): boolean } }).parse({ customId, inCachedGuild: () => true }).isSome();

function interaction(customId: string, extra: object = {}) {
	return {
		id: 'i1',
		customId,
		guildId: 'g1',
		user: { id: 'u1' },
		message: { id: 'm1' },
		inCachedGuild: () => true,
		isStringSelectMenu: () => false,
		deferUpdate: vi.fn(async () => undefined),
		deferReply: vi.fn(async () => undefined),
		update: vi.fn(async () => undefined),
		showModal: vi.fn(async () => undefined),
		editReply: vi.fn(async (_payload: any) => ({ id: 'listen', attachments: new Map([['a1', { id: 'a1' }]]) })),
		followUp: vi.fn(async (_payload: any) => ({ id: 'listen', attachments: new Map([['a1', { id: 'a1' }]]) })),
		...extra
	};
}

async function run(handler: VoiceLabPressHandler | VoiceLabFormsHandler, target: ReturnType<typeof interaction>) {
	const parsed = handler.parse(target as never) as unknown as { unwrap(): never };
	await handler.run(target as never, parsed.unwrap());
	return target;
}
const lastScreen = (target: ReturnType<typeof interaction>) => json(target.editReply.mock.lastCall![0].components);

beforeEach(() => {
	Object.assign(mocks.container, {
		logger: { warn: vi.fn(), error: vi.fn() },
		screenTurns: new ScreenTurns(),
		ttsUserSettings: { get: vi.fn(async () => ({ voice: null })), set: vi.fn(async () => true), clearVoice: vi.fn(async () => undefined) },
		voiceLab: {
			voices: vi.fn(async () => [voice]),
			leftToday: vi.fn(async () => 3),
			nextDailyReset: () => new Date(0),
			draft: vi.fn(async () => null),
			lastForm: vi.fn(async () => ({ description: '낮은 목소리', language: 'ja' })),
			findProblem: vi.fn(async () => null),
			start: vi.fn(),
			watch: vi.fn(),
			getDesign: vi.fn(),
			candidateAudio: vi.fn(async () => Buffer.from('ogg')),
			settleFailed: vi.fn(async () => undefined),
			forgetDraft: vi.fn(async () => undefined),
			cancel: vi.fn(async () => undefined),
			save: vi.fn(async () => voice),
			remove: vi.fn(async () => undefined)
		}
	});
});

describe('목소리 만들기 버튼', () => {
	it('모든 화면의 버튼과 입력창을 핸들러 하나만 받아요', () => {
		const list = { usedVoiceId: null, left: 3, hasDraft: true };
		const done = design('done', 'ready', 'failed');
		const problems = ['blocked', 'full', 'daily', 'busy', 'crowded', 'tooOften', 'down', 'failed'] as const;
		const screens = [
			labListView({ ...list, voices: [] }),
			labListView({ ...list, voices: [voice] }),
			labProgressView(design('running', 'pending'), ''),
			labPickView(done, '', 1),
			labSavedView(voice),
			labVoiceView(voice, true),
			labVoiceView(voice, false),
			labRemoveView(voice),
			labExpiredView(),
			...problems.map((problem) => labProblemView(problem, new Date(0)))
		];
		for (const screen of screens) {
			const ids = customIds(screen.toJSON());
			expect(ids.length).toBeGreaterThan(0);
			expect(new Set(ids).size).toBe(ids.length);
			for (const id of ids) expect(id === 'tts:v1:home' || (claims(press, id) && !claims(forms, id))).toBe(true);
		}
		for (const modal of [labForm(null), labNameForm(DESIGN_ID, 1), labRenameForm(KEY, '이름')]) {
			const id = modal.toJSON().custom_id;
			expect(claims(forms, id) && !claims(press, id)).toBe(true);
		}
	});

	it('만들지 못한 후보는 누를 수 없고 몇 번인지 알려줘요', () => {
		const view = json(labPickView(design('done', 'ready', 'ready', 'ready', 'failed'), '낮은 목소리', 2).toJSON());
		expect(view).toContain('후보 3개 중에서 골라 주세요');
		expect(view).toContain('4번은 만들지 못했어요');
		expect(view.match(/"disabled":true/g)).toHaveLength(1);
	});

	it('목소리 서버에 닿지 않으면 꺼져 있다고 알려줘요', async () => {
		mocks.container.voiceLab.voices.mockRejectedValue(new TtsError('unreachable', ''));
		expect(lastScreen(await run(press, interaction(voiceLabId.encode('list'))))).toContain('지금은 목소리를 만들 수 없어요');
	});

	it('만들 수 있으면 지난 설명을 채운 입력창을, 아니면 이유를 보여줘요', async () => {
		const open = await run(press, interaction(voiceLabId.encode('create')));
		expect(json(open.showModal.mock.lastCall)).toContain('낮은 목소리');
		mocks.container.voiceLab.findProblem.mockResolvedValue('daily');
		const blocked = await run(press, interaction(voiceLabId.encode('create')));
		expect(blocked.showModal).not.toHaveBeenCalled();
		expect(json(blocked.update.mock.lastCall)).toContain('오늘은 다 만들었어요');
	});

	it('지우면 이 목소리를 쓰던 모든 서버의 설정도 돌려요', async () => {
		await run(press, interaction(voiceLabId.encode('confirmRemove', { voiceKey: KEY })));
		expect(mocks.container.voiceLab.remove).toHaveBeenCalledWith('u1', voice.id);
		expect(mocks.container.ttsUserSettings.clearVoice).toHaveBeenCalledWith('u1', voice.id);
	});

	it('사라진 후보를 고르면 이름을 묻지 않아요', async () => {
		mocks.container.voiceLab.getDesign.mockRejectedValue(new TtsError('design_not_found', ''));
		const target = await run(press, interaction(voiceLabId.encode('choose', { designId: DESIGN_ID, candidate: 2 })));
		expect(target.showModal).not.toHaveBeenCalled();
		expect(json(target.update.mock.lastCall)).toContain('후보가 사라졌어요');
	});
});

describe('목소리 만들기 진행', () => {
	const submit = () =>
		interaction(voiceLabId.encode('form'), { fields: { getTextInputValue: () => '낮은 목소리', getStringSelectValues: () => ['ko'] } });

	it('먼저 만든 후보를 새 메시지로 보내고, 다음 후보는 앞의 파일을 남긴 채 붙여요', async () => {
		const first = design('running', 'ready', 'pending');
		mocks.container.voiceLab.start.mockResolvedValue({ ok: true, draft, design: first });
		mocks.container.voiceLab.watch.mockImplementation(async (_user: string, seen: LabDesign, onChange: (d: LabDesign) => Promise<void>) => {
			await onChange(seen);
			return { kind: 'finished', design: design('done', 'ready', 'ready') };
		});
		const target = await run(forms, submit());
		expect(target.followUp).toHaveBeenCalledOnce();
		expect(target.followUp.mock.lastCall![0].files.map((file: { name: string }) => file.name)).toEqual(['1.ogg']);
		const append = target.editReply.mock.calls.map(([sent]) => sent).find((sent) => sent.message === 'listen');
		expect(append.files.map((file: { name: string }) => file.name)).toEqual(['2.ogg']);
		expect(append.attachments).toEqual([{ id: 'a1' }]);
		expect(lastScreen(target)).toContain('어떤 목소리가 마음에 드나요?');
	});

	it('모두 실패하거나 라우터가 작업을 잃으면 횟수를 돌려줘요', async () => {
		mocks.container.voiceLab.start.mockResolvedValue({ ok: true, draft, design: design('running', 'pending') });
		mocks.container.voiceLab.watch.mockResolvedValueOnce({ kind: 'finished', design: design('failed', 'failed') });
		expect(lastScreen(await run(forms, submit()))).toContain('후보를 만들지 못했어요');
		mocks.container.voiceLab.watch.mockResolvedValueOnce({ kind: 'gone' });
		mocks.container.voiceLab.draft.mockResolvedValue(draft);
		expect(lastScreen(await run(forms, submit()))).toContain('후보를 만들지 못했어요');
		expect(mocks.container.voiceLab.settleFailed).toHaveBeenCalledTimes(2);
	});

	it('그만두기를 누르면 늦게 끝난 진행 화면이 목록을 덮지 않아요', async () => {
		let finish!: (end: object) => void;
		mocks.container.voiceLab.start.mockResolvedValue({ ok: true, draft, design: design('running', 'pending') });
		mocks.container.voiceLab.watch.mockReturnValue(new Promise((resolve) => (finish = resolve)));
		const making = submit();
		const running = run(forms, making);
		await vi.waitFor(() => expect(mocks.container.voiceLab.watch).toHaveBeenCalled());
		const drawn = making.editReply.mock.calls.length;
		const stopped = await run(press, interaction(voiceLabId.encode('stop', { designId: DESIGN_ID })));
		finish({ kind: 'gone' });
		await running;
		expect(lastScreen(stopped)).toContain('내가 만든 목소리 1/5');
		expect(making.editReply.mock.calls).toHaveLength(drawn);
	});

	it('저장하다가 한도를 넘거나 후보가 사라지면 맞는 화면을 보여줘요', async () => {
		const name = () =>
			interaction(voiceLabId.encode('nameForm', { designId: DESIGN_ID, candidate: 1 }), { fields: { getTextInputValue: () => ' 새벽 ' } });
		expect(lastScreen(await run(forms, name()))).toContain('새벽 라디오 목소리를 저장했어요');
		expect(mocks.container.voiceLab.save).toHaveBeenCalledWith({ userId: 'u1', designId: DESIGN_ID, candidate: 1, name: '새벽' });
		mocks.container.voiceLab.save.mockRejectedValueOnce(new TtsError('voice_limit_reached', ''));
		expect(lastScreen(await run(forms, name()))).toContain('더 저장할 수 없어요');
		mocks.container.voiceLab.save.mockRejectedValueOnce(new TtsError('design_not_found', ''));
		expect(lastScreen(await run(forms, name()))).toContain('후보가 사라졌어요');
	});
});
