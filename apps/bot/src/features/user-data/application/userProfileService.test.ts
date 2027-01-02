import { beforeEach, describe, expect, it, vi } from 'vitest';
import { isValidIntro, UserProfileService } from './userProfileService.ts';

const upsert = vi.fn();
const update = vi.fn();
const findUnique = vi.fn();

const service = new UserProfileService({
	db: { user: { upsert, update, findUnique } } as never,
	getGameRecords: () => ({}) as never,
	getAttendance: () => ({}) as never
});

beforeEach(() => {
	upsert.mockReset();
	update.mockReset();
	findUnique.mockReset();
});

describe('isValidIntro', () => {
	it('1~120자를 받아들여요', () => {
		expect(isValidIntro('음악과 함께 보내는 시간을 좋아해요.')).toBe(true);
		expect(isValidIntro('a'.repeat(120))).toBe(true);
	});

	it('빈 문자열·공백·121자는 거절해요', () => {
		expect(isValidIntro('')).toBe(false);
		expect(isValidIntro('   ')).toBe(false);
		expect(isValidIntro('a'.repeat(121))).toBe(false);
	});
});

describe('UserProfileService.setIntro', () => {
	it('앞뒤 공백을 정리해 저장해요', async () => {
		upsert.mockResolvedValue({});
		await expect(service.setIntro('user', '  코딩할 때 듣는 음악  ')).resolves.toBe(true);
		expect(upsert).toHaveBeenCalledWith({
			where: { id: 'user' },
			create: { id: 'user', intro: '코딩할 때 듣는 음악' },
			update: { intro: '코딩할 때 듣는 음악' }
		});
	});

	it('유효하지 않으면 저장하지 않아요', async () => {
		await expect(service.setIntro('user', '   ')).resolves.toBe(false);
		expect(upsert).not.toHaveBeenCalled();
	});
});

describe('UserProfileService.clearIntro', () => {
	it('등록된 소개를 지우고 true를 돌려줘요', async () => {
		findUnique.mockResolvedValue({ intro: '코딩할 때 듣는 음악' });
		update.mockResolvedValue({});
		await expect(service.clearIntro('user')).resolves.toBe(true);
		expect(update).toHaveBeenCalledWith({ where: { id: 'user' }, data: { intro: null } });
	});

	it('소개가 없으면 지우지 않고 false를 돌려줘요', async () => {
		findUnique.mockResolvedValue({ intro: null });
		await expect(service.clearIntro('user')).resolves.toBe(false);
		expect(update).not.toHaveBeenCalled();

		findUnique.mockResolvedValue(null);
		await expect(service.clearIntro('user')).resolves.toBe(false);
		expect(update).not.toHaveBeenCalled();
	});
});
