import { describe, expect, it } from 'vitest';
import { customCommandDesignView, customCommandListView } from './customCommand.ts';

describe('customCommandDesignView', () => {
	it('디자인 항목을 컨테이너로 만들고 텍스트는 치환 함수를 거쳐요', () => {
		const container = customCommandDesignView(
			{ accentColor: 'blue', items: [{ kind: 'text', content: '## 공지 {argv0}' }, { kind: 'separator' }] },
			(text) => text.replace('{argv0}', '시루')
		);
		const json = JSON.stringify(container.toJSON());
		expect(json).toContain('## 공지 시루');
		expect(json).not.toContain('{argv0}');
	});
});

describe('customCommandListView', () => {
	it('개수와 쓰는 모양을 한 줄씩 보여줘요', () => {
		const json = JSON.stringify(
			customCommandListView([
				{ usage: '!규칙', description: '서버 규칙을 보여줘요' },
				{ usage: '/노래', description: '' }
			]).toJSON()
		);
		expect(json).toContain('서버 명령어 2개');
		expect(json).toContain('`!규칙` 서버 규칙을 보여줘요');
		expect(json).toContain('`/노래` 설명 없음');
	});

	it('비어 있으면 어디서 만드는지 알려요', () => {
		expect(JSON.stringify(customCommandListView([]).toJSON())).toContain('대시보드에서 만들 수 있어요');
	});
});
