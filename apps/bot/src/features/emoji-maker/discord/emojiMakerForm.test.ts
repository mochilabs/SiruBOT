import { ComponentType } from 'discord.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	session: vi.fn(),
	assertChannel: vi.fn(),
	getGuild: vi.fn(async () => ({ disabledModules: [] as string[] })),
	maker: { isEnabled: vi.fn(() => true), canReadImages: vi.fn(() => true) }
}));
vi.mock('./emojiMakerSession.ts', () => ({ runEmojiMakerSession: mocks.session }));
vi.mock('../../../lib/commandChannelAccess.ts', () => ({ assertCommandChannel: mocks.assertChannel }));
vi.mock('@sapphire/framework', () => ({
	UserError: class extends Error {
		public readonly identifier: string;
		public constructor(options: { identifier: string; message: string }) {
			super(options.message);
			this.identifier = options.identifier;
		}
	},
	container: { emojiMaker: mocks.maker, guildService: { getGuild: mocks.getGuild }, logger: {} }
}));

import { mojiId } from './customIds.ts';
import { openEmojiMaker, submitEmojiMakerForm } from './emojiMakerForm.ts';
import { EMOJI_FORM_FIELDS } from './views/emojiMakerModal.ts';

const png = { url: 'https://cdn.discordapp.com/ephemeral-attachments/1/2/a.png', contentType: 'image/png', size: 1024 };

async function openedModal() {
	const interaction = { guildId: 'g1', showModal: vi.fn() };
	await openEmojiMaker(interaction as never);
	return interaction.showModal.mock.lastCall![0].toJSON();
}

function submission({ description = '', image, hasImageField = true }: { description?: string; image?: object; hasImageField?: boolean }) {
	const submitted = {
		deferred: false,
		deferReply: vi.fn(async () => {
			submitted.deferred = true;
		}),
		deleteReply: vi.fn(async () => {}),
		fields: {
			fields: new Map(hasImageField ? [[EMOJI_FORM_FIELDS.image, {}]] : []),
			getTextInputValue: () => description,
			getUploadedFiles: () => (image ? { first: () => image } : null)
		}
	};
	return submitted;
}

describe('이모지 만들기 입력창', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.maker.isEnabled.mockReturnValue(true);
		mocks.maker.canReadImages.mockReturnValue(true);
		mocks.assertChannel.mockResolvedValue(undefined);
		mocks.session.mockResolvedValue(undefined);
	});

	it('설명과 그림 칸을 모두 비워 둘 수 있게 열어요', async () => {
		const modal = await openedModal();
		expect(mojiId.decode(modal.custom_id)).toEqual({ action: 'form' });
		const inputs = modal.components.flatMap((c: { component?: object }) => (c.component ? [c.component] : []));
		expect(inputs).toMatchObject([
			{ type: ComponentType.TextInput, custom_id: EMOJI_FORM_FIELDS.description, required: false },
			{ type: ComponentType.FileUpload, custom_id: EMOJI_FORM_FIELDS.image, required: false, min_values: 0, max_values: 1 }
		]);
	});

	it('그림을 읽을 수 없는 봇에서는 그림 칸 없이 설명을 꼭 받아요', async () => {
		mocks.maker.canReadImages.mockReturnValue(false);
		const modal = await openedModal();
		expect(modal.components).toHaveLength(1);
		expect(modal.components[0].component).toMatchObject({ type: ComponentType.TextInput, required: true });

		await submitEmojiMakerForm(submission({ description: '고양이', hasImageField: false }) as never);
		expect(mocks.session.mock.lastCall![3]).toMatchObject({ description: '고양이', imageUrl: null });
	});

	it('꺼진 봇이나 막힌 채널에서는 입력창을 열지 않아요', async () => {
		mocks.maker.isEnabled.mockReturnValue(false);
		await expect(openedModal()).rejects.toMatchObject({ identifier: 'emojimaker_disabled' });
		mocks.maker.isEnabled.mockReturnValue(true);
		mocks.assertChannel.mockRejectedValue(new Error('blocked'));
		await expect(openedModal()).rejects.toThrow('blocked');
	});

	it('서버에서 AI 기능을 껐으면 입력창을 열지 않아요', async () => {
		mocks.getGuild.mockResolvedValueOnce({ disabledModules: ['ai'] });
		const interaction = { guildId: 'g1', showModal: vi.fn() };
		await expect(openEmojiMaker(interaction as never)).rejects.toThrow('기능이 꺼져 있어요');
		expect(interaction.showModal).not.toHaveBeenCalled();
	});

	it('설명만 쓰면 모두에게, 그림을 올리면 나에게만 답해요', async () => {
		const text = submission({ description: '고양이' });
		await submitEmojiMakerForm(text as never);
		expect(text.deferReply).toHaveBeenCalledWith(undefined);

		const image = submission({ image: png });
		await submitEmojiMakerForm(image as never);
		expect(JSON.stringify(image.deferReply.mock.lastCall)).toContain('flags');
		expect(mocks.session.mock.lastCall![3]).toEqual({ description: '', imageUrl: png.url, imageType: 'image/png' });
	});

	it.each([
		['아무것도 없음', {}, 'emojimaker_empty'],
		['다른 형식', { image: { ...png, contentType: 'image/gif' } }, 'emojimaker_bad_image'],
		['너무 큰 그림', { image: { ...png, size: 11 * 1024 * 1024 } }, 'emojimaker_bad_image']
	])('%s이면 답장을 시작하기 전에 거절해요', async (_name, input, identifier) => {
		const submitted = submission(input);
		await expect(submitEmojiMakerForm(submitted as never)).rejects.toMatchObject({ identifier });
		expect(submitted.deferReply).not.toHaveBeenCalled();
		expect(mocks.session).not.toHaveBeenCalled();
	});

	it('그리다 실패하면 진행 화면을 지우고 이유를 던져요', async () => {
		mocks.session.mockRejectedValue(new Error('busy'));
		const submitted = submission({ description: '고양이' });
		await expect(submitEmojiMakerForm(submitted as never)).rejects.toThrow('busy');
		expect(submitted.deleteReply).toHaveBeenCalledOnce();
	});
});
