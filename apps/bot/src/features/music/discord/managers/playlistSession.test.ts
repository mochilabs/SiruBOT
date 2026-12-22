import { beforeEach, describe, expect, it, vi } from 'vitest';
import { container, UserError } from '@sapphire/framework';
import { AppError } from '../../../../lib/appError.ts';

const { reportError } = vi.hoisted(() => ({ reportError: vi.fn() }));
vi.mock('../../../../lib/errorReport.ts', () => ({ reportError }));

import { playlistErrorMessage } from './playlistSession.ts';

const GENERIC = '처리하지 못했어요.';
const logError = vi.fn();

beforeEach(() => {
	vi.clearAllMocks();
	(container as { logger: unknown }).logger = { error: logError };
});

describe('playlistErrorMessage', () => {
	it('사용자에게 보여 주려고 던진 오류는 그 문구를 써요', () => {
		expect(playlistErrorMessage(new AppError('conflict', '이미 같은 이름이 있어요.'), GENERIC)).toBe('이미 같은 이름이 있어요.');
		expect(playlistErrorMessage(new UserError({ identifier: 'x', message: '곡을 찾지 못했어요.' }), GENERIC)).toBe('곡을 찾지 못했어요.');
		expect(reportError).not.toHaveBeenCalled();
	});

	it('내부 오류는 원문을 숨기고 로그와 Sentry에 남겨요', () => {
		const error = new Error('Invalid `prisma.playlist.findFirst()` invocation: connect ECONNREFUSED 10.0.0.5:5432');
		expect(playlistErrorMessage(error, GENERIC)).toBe(GENERIC);
		expect(logError).toHaveBeenCalledWith('[playlistSession]', error);
		expect(reportError).toHaveBeenCalledWith(error);
	});
});
