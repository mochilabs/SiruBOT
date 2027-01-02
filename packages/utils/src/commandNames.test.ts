import { describe, expect, it } from 'vitest';
import { COMMAND_NAMES } from './commandNames.js';
import { CUSTOM_COMMAND_RESERVED_NAMES } from './customCommand.js';

describe('명령 이름표', () => {
	it('개발 서버 전용 명령을 뺀 모든 이름은 커스텀 명령이 쓸 수 없어요', () => {
		const reserved = new Set<string>(CUSTOM_COMMAND_RESERVED_NAMES);
		const names = Object.entries(COMMAND_NAMES)
			.filter(([name]) => name !== 'dev')
			.flat();
		expect(names.filter((name) => !reserved.has(name))).toEqual([]);
	});
});
