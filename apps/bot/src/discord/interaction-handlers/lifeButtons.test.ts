import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	fetchWeather: vi.fn(),
	trackDelivery: vi.fn(),
	renderWeatherCard: vi.fn(async (): Promise<Buffer | null> => null),
	GatewayDomainError: class extends Error {
		public constructor(
			public readonly identifier: string,
			message: string
		) {
			super(message);
		}
	}
}));
vi.mock('../../services/dataApiClient.ts', () => ({
	fetchWeather: mocks.fetchWeather,
	trackDelivery: mocks.trackDelivery,
	GatewayDomainError: mocks.GatewayDomainError
}));
vi.mock('@sapphire/framework', () => ({
	InteractionHandler: class {
		some = (value?: unknown) => ({ isSome: () => true, unwrap: () => value });
		none = () => ({ isSome: () => false });
	},
	InteractionHandlerTypes: { Button: 'button' },
	UserError: class extends Error {
		public constructor(options: { message: string }) {
			super(options.message);
		}
	},
	container: { dataApi: { renderWeatherCard: mocks.renderWeatherCard } }
}));
vi.mock('@sapphire/decorators', () => ({ ApplyOptions: () => (target: unknown) => target }));

import { deliveryId, weatherId } from '../customIds.ts';
import { DeliveryButtonHandler } from './deliveryButton.ts';
import { WeatherButtonHandler } from './weatherButton.ts';

const owner = '123456789012345678';
const weatherResult = { localityName: '서울', country: '', query: '서울', weatherTextKo: '맑음', daily: [], scope: 'now', observedAt: '' };
const press = (customId: string, userId = owner) => ({
	customId,
	user: { id: userId },
	deferUpdate: vi.fn(),
	editReply: vi.fn(),
	reply: vi.fn()
});
async function run(handler: { parse(i: never): unknown; run(i: never, id: never): Promise<void> }, interaction: object) {
	const parsed = handler.parse(interaction as never) as { isSome(): boolean; unwrap(): never };
	expect(parsed.isSome()).toBe(true);
	await handler.run(interaction as never, parsed.unwrap());
}
const weatherButton = weatherId.encode('day', { scope: 'now', userId: owner, place: Buffer.from('서울').toString('base64url') });

describe('날씨와 택배 버튼', () => {
	beforeEach(() => vi.clearAllMocks());

	it('날씨는 연 사람이 누르면 같은 위치를 다시 조회해요', async () => {
		mocks.fetchWeather.mockResolvedValue(weatherResult);
		const interaction = press(weatherButton);
		await run(new WeatherButtonHandler({} as never, {} as never), interaction);
		expect(mocks.fetchWeather).toHaveBeenCalledExactlyOnceWith('서울', 'now');
		expect(interaction.editReply).toHaveBeenCalledOnce();
	});

	it('날씨는 다른 사람이 누르면 조회하지 않고 알려요', async () => {
		const interaction = press(weatherButton, '999999999999999999');
		await run(new WeatherButtonHandler({} as never, {} as never), interaction);
		expect(mocks.fetchWeather).not.toHaveBeenCalled();
		expect(JSON.stringify(interaction.reply.mock.lastCall)).toContain('연 사람만');
	});

	it('다시 조회하지 못하면 보던 화면을 그대로 두고 이유를 던져요', async () => {
		mocks.fetchWeather.mockRejectedValue(new mocks.GatewayDomainError('weather_unreachable', '날씨 서버에 연결할 수 없어요.'));
		const interaction = press(weatherButton);
		await expect(run(new WeatherButtonHandler({} as never, {} as never), interaction)).rejects.toThrow('날씨 서버에 연결할 수 없어요.');
		expect(interaction.editReply).not.toHaveBeenCalled();
	});

	it('택배 새로고침은 버튼에 담긴 운송장을 다시 조회해요', async () => {
		mocks.trackDelivery.mockResolvedValue({ carrier: { id: 'kr.hanjin', name: '한진' }, stateText: '이동중', progresses: [] });
		const interaction = press(deliveryId.encode('refresh', { carrier: 'kr.hanjin', number: '123456789012' }));
		await run(new DeliveryButtonHandler({} as never, {} as never), interaction);
		expect(mocks.trackDelivery).toHaveBeenCalledExactlyOnceWith('kr.hanjin', '123456789012');
		expect(interaction.editReply).toHaveBeenCalledOnce();
	});
});
