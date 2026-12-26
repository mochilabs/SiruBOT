import { featureModule } from '@sirubot/utils/modules';
import { expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ record: vi.fn() }));
vi.mock('@sapphire/framework', () => ({
	Events: {},
	Listener: class {},
	container: { logger: { debug: vi.fn() }, usageRecorder: { record: mocks.record } }
}));
vi.mock('@sapphire/decorators', () => ({ ApplyOptions: () => (target: unknown) => target }));

import { ContextMenuCommandSuccess } from './contextMenuCommandSuccess.ts';

it.each([
	['Play This', 'music'],
	['Read Aloud', 'ai'],
	['View Profile', 'community']
])('%s 메뉴도 사용 횟수에 넣고 %s 기능으로 세요', (name, moduleId) => {
	mocks.record.mockClear();
	const interaction = { guildId: 'guild', guild: null, user: { id: 'user', username: '하루' } };
	new ContextMenuCommandSuccess({} as never, {}).run({ interaction, command: { name } } as never);
	expect(mocks.record).toHaveBeenCalledExactlyOnceWith('guild', `cmd:${name}`);
	expect(featureModule(`cmd:${name}`)).toBe(moduleId);
});
