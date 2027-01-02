import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setConfigForTesting } from '../../../../lib/config.ts';
import { makeTestConfig } from '../../../../lib/config.testing.ts';
import FilterButtonHandler from './filterButton.ts';
import FilterSelectMenuHandler from './filterSelectMenu.ts';
import SettingsInteractionHandler, { SETTINGS_ACTIONS } from './settings.ts';
import { SettingsModalHandler } from './settingsModal.ts';
import { filterView } from '../views/filter.ts';
import { settingsView, type SettingsMode } from '../views/settings.ts';
import { crossfadeModal, jtcTemplateModal } from '../settings/modals.ts';
import { SETTINGS_SCREENS, isMusicSubpage } from '../settings/types.ts';
import { searchResults, songSearchModal } from '../views/search.ts';
import { playlistLibraryView } from '../views/playlist.ts';
import { addedTrackCard, askPlaylistAdd, trackChoicesView } from '../views/play.ts';
import { panelIdleView } from '../views/panelIdle.ts';
import SongSearchButtonHandler from './songSearchButton.ts';
import SongSearchFormHandler from './songSearchForm.ts';
import { decodeQueueButtonId, decodeQueueFormId } from '../utils/queueViewId.ts';
import { queueEmpty, queueMoveModal } from '../views/queue.ts';
import { voteSkip } from '../views/skip.ts';
import PlayerMenuHandler from './playerMenu.ts';
import ControllerMenuHandler from './controllerMenu.ts';
import PlayerFormsHandler from './playerForms.ts';
import { lyricsSearchModal, morePanel, playerMenuRow, queuePageModal, seekModal, volumeModal } from '../views/playerMenu.ts';
import { recommendView } from '../views/recommend.ts';
import { recentTracksView } from '../views/recentTracks.ts';
import { trackSaveView } from '../views/trackSave.ts';
import {
	addedTrackId,
	controllerId,
	filterId,
	spatialId,
	libraryId,
	panelId,
	playlistAddId,
	recommendId,
	searchId,
	settingsId,
	trackSaveId,
	voteSkipId
} from '../customIds.ts';

vi.mock('@sapphire/framework', () => ({
	InteractionHandler: class {
		some = (value?: unknown) => ({ isSome: () => true, unwrap: () => value });
		none = () => ({ isSome: () => false });
	},
	InteractionHandlerTypes: { Button: 'button', SelectMenu: 'select-menu', MessageComponent: 'message-component', ModalSubmit: 'modal-submit' },
	container: {}
}));
vi.mock('@sapphire/decorators', () => ({ ApplyOptions: () => (target: unknown) => target }));

function ids(rendered: unknown): string[] {
	return [...JSON.stringify(rendered).matchAll(/"custom_id":"([^"]+)"/g)].map((match) => match[1]!);
}

const ctx = {} as never;
const BASE_GUILD = {
	sponsorBlockSegments: [],
	djRoleId: null,
	textChannelId: null,
	voiceChannelId: null,
	pinnedChannelId: null,
	panelInputMode: 'play',
	textChannelDeleteInput: false,
	enableController: true,
	related: false,
	repeat: 'off',
	jtcEnabled: false,
	jtcMarkerChannelId: null,
	jtcTemplate: '{user}',
	jtcUserLimit: 0
};
const EXTRA_GUILD = {
	volume: 100,
	disabledModules: [],
	silenceSkip: true,
	crossfadeEnabled: false,
	crossfadeMs: 5000,
	normalizationEnabled: false,
	automixEnabled: false,
	automixMaxTempoChange: 0.06,
	automixMinConfidence: 0.3,
	ttsAnnounceMode: 'sequential',
	aiEnabled: false,
	aiEnabledChannelIds: ['9'],
	aiDisabledChannelIds: [],
	emojiEnlargeEnabled: false,
	emojiEnlargeEnabledChannelIds: [],
	emojiEnlargeDisabledChannelIds: [],
	quoteEnabled: true,
	quoteEnabledChannelIds: [],
	quoteDisabledChannelIds: [],
	embedFixEnabled: false,
	embedFixEnabledChannelIds: ['9'],
	embedFixDisabledChannelIds: [],
	embedFixSites: [],
	flightEnabled: false,
	flightEnabledChannelIds: [],
	flightDisabledChannelIds: [],
	countingEnabled: true,
	countingChannelId: '8'
};
/** 조건이 맞을 때만 보이는 버튼까지 모두 나오는 설정이에요. */
const EVERY_CONTROL = {
	...EXTRA_GUILD,
	djRoleId: '1',
	panelChannelId: '2',
	voiceChannelId: '3',
	jtcEnabled: true,
	jtcMarkerChannelId: '5',
	crossfadeEnabled: true
};
const claims = (handler: { parse(i: never): { isSome(): boolean } }, customId: string) =>
	handler.parse({ customId, inCachedGuild: () => true, isStringSelectMenu: () => false } as never).isSome();

const TRACK = { info: { title: '곡', author: '가수', identifier: 'id-1', duration: 1000 } } as never;

describe('player menu custom ids', () => {
	it('the menu and its forms are claimed by their own handlers only', () => {
		const menu = new PlayerMenuHandler(ctx, ctx);
		const forms = new PlayerFormsHandler(ctx, ctx);
		const [menuId] = ids(playerMenuRow().toJSON());
		const choose = (value: string) => menu.parse({ customId: menuId, values: [value], inCachedGuild: () => true } as never);
		expect(choose('lyrics').isSome()).toBe(true);
		expect(choose('unknown').isSome()).toBe(false);
		// 하트로 합친 담기는 메뉴에 없지만, 배포 전에 떠 있던 메뉴에서는 눌러요.
		expect(JSON.stringify(playerMenuRow().toJSON())).not.toContain('담기');
		expect(choose('save').isSome()).toBe(true);

		const panelIds = ids(morePanel({ canShuffle: true, autoplay: false, repeatMode: 'off', liveLyrics: false }).toJSON());
		expect(panelIds).toHaveLength(11);
		for (const id of panelIds) expect(controllerId.decode(id)?.action, id).toBe('morePick');

		for (const modal of [
			seekModal(),
			volumeModal({ music: 80, tts: 100, duck: 30 }),
			lyricsSearchModal(),
			queuePageModal({ page: 1, pages: 3 })
		]) {
			const [formId, ...inputs] = ids(modal.toJSON());
			expect(claims(forms as never, formId!), formId).toBe(true);
			for (const id of inputs) expect(controllerId.decode(id), id).not.toBeNull();
		}
		expect(claims(forms as never, menuId!)).toBe(false);

		const overflowMenu = new ControllerMenuHandler(ctx, ctx);
		const parseMenu = (customId: string, isMenuActionItem = true) =>
			overflowMenu.parse({ customId, inCachedGuild: () => true, isMenuActionItem: () => isMenuActionItem } as never).isSome();
		expect(parseMenu(controllerId.encode('voiceServer'), true)).toBe(true);
		expect(parseMenu(controllerId.encode('voiceServer'), false)).toBe(false);
		expect(parseMenu(controllerId.encode('pause'), true)).toBe(false);
	});

	it('recommendation, save and recent track views only render decodable ids', () => {
		expect(ids(recommendView(TRACK, [TRACK, TRACK]).toJSON()).map((id) => recommendId.decode(id)?.action)).toEqual(['pick', 'all', 'more']);
		const targets = [{ id: 'p1', name: '즐겨찾기', trackCount: 3 }];
		expect(ids(trackSaveView(TRACK, targets).toJSON()).map((id) => trackSaveId.decode(id)?.action)).toEqual(['pick', 'create']);
		const recent = [{ id: 't1', title: '곡', artist: '가수', playedAt: new Date(0) }];
		expect(ids(recentTracksView(recent).toJSON()).map((id) => panelId.decode(id)?.action)).toEqual(['recent']);
	});
});

describe('song search and queue custom ids', () => {
	const inputIds = (modal: { toJSON(): unknown }) => ids(modal.toJSON());

	it('the search button and its form are claimed by their own handlers only', () => {
		const button = new SongSearchButtonHandler(ctx, ctx);
		const form = new SongSearchFormHandler(ctx, ctx);
		const [formId, field] = inputIds(songSearchModal());
		expect(claims(button as never, searchId.encode('open'))).toBe(true);
		expect(claims(form as never, searchId.encode('open'))).toBe(false);
		expect([claims(button as never, formId!), claims(form as never, formId!)]).toEqual([false, true]);
		expect(searchId.decode(field!)?.action).toBe('query');
	});

	it('the idle player view opens the search form, the recent menu and the library', () => {
		const recent = [{ id: 't1', title: '곡', artist: '가수', url: 'https://music/1' }];
		const rendered = ids(panelIdleView({ inputMode: null, recent, dashboardUrl: null, guildId: 'g' }).toJSON());
		expect(rendered.map((id) => panelId.decode(id)?.action ?? searchId.decode(id)?.action)).toEqual(['recent', 'open', 'playlist']);
	});

	it('queue forms and the empty queue render decodable ids', () => {
		const view = { ownerId: '111111111111111111', page: 1, token: 'v1.0.abc' };
		expect(decodeQueueFormId(inputIds(queueMoveModal(view, 20))[0]!)).toMatchObject({ action: 'moveForm' });
		const empty = ids(queueEmpty({ ownerId: view.ownerId, canRecommend: true }).toJSON());
		expect(empty.map((id) => decodeQueueButtonId(id)?.action)).toEqual(['add', 'recommend']);
	});

	it('the added track card shows only the buttons that can work', () => {
		const props = { track: TRACK, queued: true, position: 1 };
		const actions = (canChange: boolean, canCancel: boolean) =>
			ids(addedTrackCard(props, { canChange, canCancel }).toJSON()).map((id) => addedTrackId.decode(id)?.action);
		expect(actions(true, true)).toEqual(['change', 'cancel', 'favorite']);
		expect(actions(false, false)).toEqual(['favorite']);
		const choices = (tracks: never[]) =>
			ids(trackChoicesView({ query: 'q', tracks, platform: 'ytsearch' }).toJSON()).map((id) => addedTrackId.decode(id)?.action);
		expect(choices([TRACK])).toEqual(['pick', 'platform']);
		expect(choices([])).toEqual(['platform']);
	});
});

describe('audio custom id round trips', () => {
	beforeEach(() => setConfigForTesting(makeTestConfig({ NOTIFIER_PANEL_LYRICS: 'true' })));
	afterEach(() => setConfigForTesting(null));

	it('filter view ids are claimed by exactly the matching handler', () => {
		const rendered = ids(filterView({ state: { toggles: ['karaoke'], eq: new Array(10).fill(0), eqPreset: null } }).toJSON());
		expect(rendered.map((id) => filterId.decode(id)?.action ?? spatialId.decode(id)?.action)).toEqual(['select', 'eq', 'open', 'reset']);
		const button = new FilterButtonHandler(ctx, ctx);
		const select = new FilterSelectMenuHandler(ctx, ctx);
		expect(rendered.map((id) => claims(button as never, id))).toEqual([false, false, false, true]);
		expect(rendered.map((id) => claims(select as never, id))).toEqual([true, true, false, false]);
		expect(claims(button as never, 'filter:reset')).toBe(false);
	});

	it('puts personal presets after the built-in ones in one menu bound to their owner', () => {
		const presets = [{ id: 'ecbbfba6-987c-46fa-b7b2-49f517db1c1e', name: '내 베이스', bands: new Array(10).fill(1) }];
		const view = filterView({
			state: { toggles: [], eq: new Array(10).fill(0), eqPreset: { kind: 'user', id: presets[0]!.id, name: '내 베이스', modified: false } },
			presetOwner: { userId: '123456789012345678', presets }
		}).toJSON();
		expect(ids(view).map((id) => filterId.decode(id))).toEqual([{ action: 'select' }, { action: 'userEq', owner: '123456789012345678' }, null]);
		const values = [...JSON.stringify(view).matchAll(/"value":"([^"]+)"/g)].map((match) => match[1]);
		expect(values.slice(-2)).toEqual(['live', presets[0]!.id]);
		const select = new FilterSelectMenuHandler(ctx, ctx);
		expect(claims(select as never, filterId.encode('userEq', { owner: '123456789012345678' }))).toBe(true);
	});

	it.each([...SETTINGS_SCREENS] as SettingsMode[])('settings %s view ids are claimed by the settings handler', (mode) => {
		const guild = {
			sponsorBlockSegments: [],
			djRoleId: null,
			textChannelId: null,
			voiceChannelId: null,
			pinnedChannelId: null,
			panelInputMode: 'play',
			textChannelDeleteInput: false,
			enableController: true,
			related: false,
			repeat: 'off',
			jtcEnabled: false,
			jtcMarkerChannelId: null,
			jtcTemplate: '{user}',
			jtcUserLimit: 0,
			...EXTRA_GUILD
		};
		const rendered = ids(settingsView(guild as never, mode).toJSON());
		const handler = new SettingsInteractionHandler(ctx, ctx);
		for (const id of rendered) {
			expect(settingsId.decode(id), id).not.toBeNull();
			expect(claims(handler as never, id), id).toBe(true);
		}
		if (mode !== 'main') expect(rendered).toContain(settingsId.encode(mode === 'embedFix' ? 'backToChatTools' : 'back'));
		expect(claims(handler as never, 'settings:toggle:controller')).toBe(false);
	});

	it('every settings action redraws the screen that holds its own control', () => {
		const guild = {
			sponsorBlockSegments: ['sponsor'],
			textChannelId: '2',
			pinnedChannelId: '4',
			panelInputMode: 'play',
			textChannelDeleteInput: false,
			enableController: true,
			related: false,
			repeat: 'off',
			jtcTemplate: '{user}',
			jtcUserLimit: 0,
			...EVERY_CONTROL
		};
		for (const [action, entry] of Object.entries(SETTINGS_ACTIONS)) {
			if (!('apply' in entry) || typeof entry.mode !== 'string' || !entry.control) continue;
			const mode = entry.mode;
			const actions = ids(settingsView(guild as never, mode, { channelId: '9' }).toJSON()).map((id) => settingsId.decode(id)?.action);
			expect(actions, `${action} -> ${mode}`).toContain(action);
		}
	});

	it('표의 모든 컨트롤이 자기 화면에만 그려지고, 컨트롤 없는 액션은 뒤로가기와 옛 버튼 별칭뿐이에요 (B-08)', () => {
		const guild = { ...BASE_GUILD, ...EVERY_CONTROL };
		const noControl = Object.entries(SETTINGS_ACTIONS)
			.filter(([, entry]) => !entry.control)
			.map(([action]) => action);
		expect(noControl).toEqual(['back', 'toggleGapless']);
		const renderedActions = (screen: SettingsMode) =>
			ids(settingsView(guild as never, screen, { channelId: '9' }).toJSON()).map((id) => settingsId.decode(id)?.action);
		for (const [action, entry] of Object.entries(SETTINGS_ACTIONS)) {
			if (!entry.control) continue;
			expect(renderedActions(entry.control.screen), `${action} on ${entry.control.screen}`).toContain(action);
			for (const other of SETTINGS_SCREENS.filter(
				(screen) => screen !== entry.control!.screen && !(action === 'navigate' && isMusicSubpage(screen))
			)) {
				expect(renderedActions(other), `${action} not on ${other}`).not.toContain(action);
			}
		}
	});

	it('모달 ID는 모달 핸들러만 받아요 (믹서 모달 포함)', () => {
		const modalHandler = new SettingsModalHandler(ctx, ctx);
		const componentHandler = new SettingsInteractionHandler(ctx, ctx);
		for (const modal of [crossfadeModal(5)]) {
			const [modalId, ...inputs] = [...JSON.stringify(modal.toJSON()).matchAll(/"custom_id":"([^"]+)"/g)].map((match) => match[1]!);
			expect(modalHandler.parse({ customId: modalId } as never).isSome()).toBe(true);
			for (const id of [modalId!, ...inputs]) expect(claims(componentHandler as never, id)).toBe(false);
		}
	});

	it('the jtc template modal is claimed by the modal handler only', () => {
		const modal = JSON.stringify(jtcTemplateModal('방').toJSON());
		const [modalId, inputId] = [...modal.matchAll(/"custom_id":"([^"]+)"/g)].map((match) => match[1]!);
		expect(modalId).toBe(settingsId.encode('jtcTemplateModal'));
		expect(inputId).toBe(settingsId.encode('jtcTemplateInput'));
		const modalHandler = new SettingsModalHandler(ctx, ctx);
		expect(modalHandler.parse({ customId: modalId } as never).isSome()).toBe(true);
		expect(modalHandler.parse({ customId: 'settings:jtc-template' } as never).isSome()).toBe(false);
		expect(claims(new SettingsInteractionHandler(ctx, ctx) as never, modalId!)).toBe(false);
	});

	it('search view ids decode to select and cancel', () => {
		const tracks = [{ info: { title: '곡', author: 'a', duration: 1000 } }];
		const rendered = ids(searchResults('q', tracks as never).toJSON());
		expect(rendered.map((id) => searchId.decode(id)?.action)).toEqual(['select', 'cancel']);
	});

	it('library view ids decode with the panel session id', () => {
		const detail = { playlist: { name: '목록' }, tracks: [{ id: 'e1', track: { title: '곡', artist: 'a' } }] };
		const playlists = [{ id: 'p1', name: '목록', description: '', _count: { tracks: 1 } }];
		const session = '123e4567-e89b-12d3-a456-426614174000';
		for (const [state, withDetail] of [
			[{ kind: 'list', page: 0 }, false],
			[{ kind: 'tracks', playlistId: 'p1', page: 0 }, true],
			[{ kind: 'removePick', playlistId: 'p1', page: 0 }, true],
			[{ kind: 'remove', playlistId: 'p1', page: 0, entryId: 'e1' }, true],
			[{ kind: 'delete', playlistId: 'p1', page: 0 }, true]
		] as const) {
			const rendered = ids(playlistLibraryView(session, state as never, playlists as never, (withDetail ? detail : null) as never).toJSON());
			expect(rendered.length).toBeGreaterThan(0);
			for (const id of rendered) expect(libraryId.decode(id), id).toMatchObject({ sessionId: session });
		}
	});

	it('playlist add and vote skip view ids decode', () => {
		const container = askPlaylistAdd({
			playlist: { name: 'p' },
			selectedTrack: { info: { title: 't', author: 'a', duration: 1, uri: 'u', artworkUrl: null, identifier: 'i' }, requester: { id: 'u' } },
			remainTracks: [{}],
			player: { queue: { tracks: [], current: null }, paused: false }
		} as never);
		expect(ids(container.toJSON()).map((id) => playlistAddId.decode(id)?.action)).toEqual(['addRemaining', 'skipRemaining']);

		const interactionId = '100000000000000001';
		const view = voteSkip({
			requiredVotes: 2,
			votes: 1,
			trackToSkip: { info: { title: 't', author: 'a', duration: 1, uri: 'u', artworkUrl: null } } as never,
			customId: voteSkipId.encode('vote', { interactionId }),
			forceCustomId: voteSkipId.encode('force', { interactionId })
		});
		expect(ids(view.toJSON()).map((id) => voteSkipId.decode(id))).toEqual([
			{ action: 'vote', interactionId },
			{ action: 'force', interactionId }
		]);
	});
});
