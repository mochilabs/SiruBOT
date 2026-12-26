import { describe, expect, it, vi } from 'vitest';

vi.mock('@sapphire/framework', () => ({ UserError: class UserError extends Error {} }));

import { errorView, supportButton } from './errorView.ts';

describe('errorView', () => {
	it('문구만 보여주고 버튼은 없어요', () => {
		expect(errorView('오류예요.').toJSON().components).toMatchObject([{ content: '오류예요.' }]);
	});

	it('지원 서버 버튼은 이름을 바꿔 쓸 수 있어요', () => {
		expect(supportButton('https://discord.gg/abc').toJSON()).toMatchObject({ label: '지원 서버', url: 'https://discord.gg/abc' });
		expect(supportButton('https://discord.gg/abc', '문의').toJSON()).toMatchObject({ label: '문의' });
	});
});
