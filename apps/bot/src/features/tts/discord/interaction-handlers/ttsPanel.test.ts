import { describe, expect, it, vi } from 'vitest';
import { TtsPanelButtonHandler } from './ttsPanelButton.ts';
import { TtsPanelSelectHandler } from './ttsPanelSelect.ts';
import { ttsId } from '../customIds.ts';
import { ttsPanelView, ttsServerView } from '../views/ttsView.ts';

vi.mock('@sapphire/framework', () => ({
	InteractionHandler: class {
		some = (value?: unknown) => ({ isSome: () => true, unwrap: () => value });
		none = () => ({ isSome: () => false });
	},
	container: {},
	InteractionHandlerTypes: { Button: 'button', SelectMenu: 'select-menu', MessageComponent: 'message-component', ModalSubmit: 'modal-submit' }
}));
vi.mock('@sapphire/decorators', () => ({ ApplyOptions: () => (target: unknown) => target }));

const ctx = {} as never;
const ids = (rendered: unknown) => [...JSON.stringify(rendered).matchAll(/"custom_id":"([^"]+)"/g)].map((match) => match[1]!);
const parsedOf = (handler: { parse(i: never): { isSome(): boolean; unwrap?(): unknown } }, interaction: object) => {
	const parsed = handler.parse(interaction as never);
	return parsed.isSome() ? parsed.unwrap!() : null;
};

describe('tts custom id round trips', () => {
	const button = new TtsPanelButtonHandler(ctx, ctx);
	const select = new TtsPanelSelectHandler(ctx, ctx);
	const claims = (customId: string, values = ['ko']) => {
		const interaction = { customId, values, inCachedGuild: () => true };
		return { button: parsedOf(button as never, interaction), select: parsedOf(select as never, interaction) };
	};

	it('화면의 버튼과 메뉴를 핸들러 하나씩만 받아요', () => {
		const preset = { enabled: true, voice: 'a', channel: 'both' };
		const panel = ttsPanelView({ preset, voices: [], serviceReady: true, lang: 'ja', channelActive: true, canManageServer: true } as never);
		const server = ttsServerView({
			channelId: 'c1',
			channelActive: true,
			alerts: { join: true, leave: false, autoJoin: false },
			from: 'voice',
			backId: ttsId.encode('home')
		});
		const claimed = [...ids(panel.toJSON()), ...ids(server.toJSON())].map((id) => claims(id));
		expect(claimed.every((entry) => (entry.button === null) !== (entry.select === null))).toBe(true);
		expect(claimed[3]!.button).toEqual({ action: 'toggle', lang: 'ja' });
		expect(claims('tts:panel:toggle:ja').button).toBeNull();
	});

	it('/설정에서 고른 TTS 낭독도 받아요', () => {
		expect(claims('settings:v1:navigate', ['tts']).select).not.toBeNull();
		expect(claims('settings:v1:navigate', ['music']).select).toBeNull();
	});
});
