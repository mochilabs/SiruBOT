import { ComponentType } from 'discord.js';
import { describe, expect, it, vi } from 'vitest';
import { addedTrackId } from '../customIds.ts';
import { ClosedAddedCardHandler } from './closedAddedCard.ts';

const mocks = vi.hoisted(() => ({ has: vi.fn() }));

vi.mock('@sapphire/framework', () => ({
	InteractionHandler: class {
		container = { sessionMessages: { has: mocks.has } };
		some() {
			return 'some';
		}
		none() {
			return 'none';
		}
	},
	InteractionHandlerTypes: { MessageComponent: 'MessageComponent' }
}));

const handler = () => new (ClosedAddedCardHandler as unknown as new () => ClosedAddedCardHandler)();
const press = (customId: string) => ({
	customId,
	message: {
		id: 'm',
		components: [
			{
				toJSON: () => ({
					type: ComponentType.Container,
					components: [{ type: ComponentType.TextDisplay }, { type: ComponentType.ActionRow }]
				})
			}
		]
	},
	update: vi.fn(),
	followUp: vi.fn()
});

describe('닫힌 곡 추가 카드', () => {
	it('받는 세션이 없을 때만 맡아요', () => {
		mocks.has.mockReturnValue(false);
		expect(handler().parse(press(addedTrackId.encode('favorite')) as never)).toBe('some');
		expect(handler().parse(press('other:v1:x') as never)).toBe('none');
		mocks.has.mockReturnValue(true);
		expect(handler().parse(press(addedTrackId.encode('favorite')) as never)).toBe('none');
	});

	it('곡 정보는 남기고 버튼만 걷어낸 뒤 알려줘요', async () => {
		const interaction = press(addedTrackId.encode('cancel'));
		await handler().run(interaction as never);
		expect(interaction.update.mock.calls[0]![0].components[0].components).toEqual([{ type: ComponentType.TextDisplay }]);
		expect(interaction.followUp).toHaveBeenCalledOnce();
	});
});
