import { beforeEach, describe, expect, it, vi } from 'vitest';
import FilterSelectMenuHandler from './filterSelectMenu.ts';

const guards = vi.hoisted(() => ({ replyGuardError: vi.fn(), guardPlayerAccess: vi.fn(async () => ({})) }));
vi.mock('../utils/interactionGuards.ts', async (importOriginal) => ({ ...(await importOriginal<object>()), ...guards }));
vi.mock('../../application/actor.ts', () => ({ actorFromMember: () => ({ userId: 'clicker' }) }));

const STATE = { toggles: [], eq: new Array(10).fill(0), eqPreset: null };
const filters = {
	applyBuiltinEqPreset: vi.fn(async () => STATE),
	applyUserEqPreset: vi.fn(async () => STATE),
	setMenuToggles: vi.fn(async () => STATE),
	listUserEqPresets: vi.fn(async () => [])
};

async function pick(value: string, userId: string) {
	const handler = Object.create(FilterSelectMenuHandler.prototype);
	Object.defineProperty(handler, 'container', { value: { audio: { getPlayer: () => ({}) }, filters } });
	const interaction = { values: [value], user: { id: userId }, guildId: 'g', member: {}, message: {}, deferUpdate: vi.fn(), editReply: vi.fn() };
	await handler.run(interaction, { action: 'userEq', owner: 'owner' });
}

describe('이퀄라이저 메뉴', () => {
	beforeEach(() => vi.clearAllMocks());

	it('내 프리셋이 함께 든 메뉴에서도 기본 프리셋을 골라요', async () => {
		await pick('bass', 'other');
		expect(filters.applyBuiltinEqPreset).toHaveBeenCalledWith({ userId: 'clicker' }, 'bass');
		expect(filters.applyUserEqPreset).not.toHaveBeenCalled();
	});

	it('내 프리셋은 창을 연 사람만 골라요', async () => {
		await pick('my-preset', 'other');
		expect(guards.replyGuardError).toHaveBeenCalledTimes(1);
		expect(filters.applyUserEqPreset).not.toHaveBeenCalled();
		await pick('my-preset', 'owner');
		expect(filters.applyUserEqPreset).toHaveBeenCalledWith({ userId: 'clicker' }, 'my-preset');
	});
});
