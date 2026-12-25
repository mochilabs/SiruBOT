import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { deliveryId, developerId, HELP_TARGETS, helpId, weatherId, WRAPPED_PERIODS, WRAPPED_SCOPES } from '../discord/customIds.ts';
import { mojiId } from '../features/emoji-maker/discord/customIds.ts';
import { fortuneId, gameId } from '../features/games/discord/customIds.ts';
import { giveawayManageId, giveawaySetupId } from '../features/giveaway/discord/customIds.ts';
import { rolePanelManageId } from '../features/role-panels/discord/customIds.ts';
import { announceListId } from '../features/scheduled-messages/discord/customIds.ts';
import { ticketFormId } from '../features/tickets/discord/customIds.ts';
import { ttsDictionaryId, ttsVoiceId } from '../features/tts/discord/customIds.ts';
import { aiMemoryId, avatarId, privacyId } from '../features/user-data/discord/customIds.ts';
import { profileId } from './screenIds.ts';

describe('panel custom id round trips', () => {
	it.each(['now', 'today', 'tomorrow', 'week'] as const)('weather keeps the %s scope', (scope) => {
		const fields = { scope, userId: '123456789012345678', place: '7ISc7Jq4' };
		expect(weatherId.decode(weatherId.encode('day', fields))).toEqual({ action: 'day', ...fields });
	});

	it('delivery refresh and emoji candidates keep what they point at', () => {
		const parcel = { carrier: 'kr.epost.ems', number: '641200008820' };
		expect(deliveryId.decode(deliveryId.encode('refresh', parcel))).toEqual({ action: 'refresh', ...parcel });
		expect(mojiId.decode(mojiId.encode('pick', { index: 3 }))).toEqual({ action: 'pick', index: 3 });
	});

	it('developer screens keep the picked page, period and scope', () => {
		for (const action of ['emojiList', 'voices', 'voiceDelete'] as const) {
			expect(developerId.decode(developerId.encode(action, { page: 12 }))).toEqual({ action, page: 12 });
		}
		for (const period of WRAPPED_PERIODS) {
			for (const scope of WRAPPED_SCOPES) {
				expect(developerId.decode(developerId.encode('wrapped', { period, scope }))).toEqual({ action: 'wrapped', period, scope });
				expect(developerId.decode(developerId.encode('wrappedCreate', { period, scope }))).toEqual({
					action: 'wrappedCreate',
					period,
					scope
				});
				expect(developerId.decode(developerId.encode('wrappedPeriod', { scope }))).toEqual({ action: 'wrappedPeriod', scope });
				expect(developerId.decode(developerId.encode('wrappedScope', { period }))).toEqual({ action: 'wrappedScope', period });
			}
		}
	});

	it.each(HELP_TARGETS)('help opens the %s screen', (target) => {
		expect(helpId.decode(helpId.encode('open', { target }))).toEqual({ action: 'open', target });
	});

	it('modal forms carry a full UUID', () => {
		const formId = randomUUID();
		expect(ticketFormId.decode(ticketFormId.encode('text', { formId }))).toEqual({ action: 'text', formId });
		expect(gameId.decode(gameId.encode('guessForm', { formId }))).toEqual({ action: 'guessForm', formId });
		expect(ttsDictionaryId.decode(ttsDictionaryId.encode('form', { formId }))).toEqual({ action: 'form', formId });
		expect(ttsVoiceId.decode(ttsVoiceId.encode('form', { formId }))).toEqual({ action: 'form', formId });
	});

	it('every panel action decodes back to itself', () => {
		const ids = [
			[helpId, ['category', 'home', 'changed', 'info', 'server']],
			[mojiId, ['form', 'reroll']],
			[fortuneId, ['open', 'pick']],
			[gameId, ['diceOpen', 'rpsAgain', 'guessOpen', 'guessStart']],
			[developerId, ['menu', 'reload', 'eval', 'emojis', 'emojiSync', 'emojiReupload', 'emojiReuploadConfirm']],
			[giveawayManageId, ['list', 'select', 'create']],
			[giveawaySetupId, ['channel', 'start', 'edit', 'conditions', 'cancel', 'required', 'blocked', 'match', 'days', 'back']],
			[rolePanelManageId, ['select', 'list']],
			[announceListId, ['list', 'select', 'create']],
			[ttsDictionaryId, ['remove', 'add', 'prev', 'next', 'home']],
			[ttsVoiceId, ['select', 'create', 'edit', 'visibility', 'delete', 'list', 'home']],
			[privacyId, ['settings', 'account']],
			[aiMemoryId, ['open', 'toggle', 'clear', 'forget']],
			[profileId, ['open', 'style', 'manage', 'intro', 'privacy', 'introForm']]
		] as const;
		for (const [codec, actions] of ids) {
			for (const action of actions) expect(codec.decode((codec.encode as (action: string) => string)(action))).toEqual({ action });
		}
	});

	it('profile, avatar and fortune ids keep whose card and which picture they show', () => {
		const userId = '111111111111111111';
		expect(profileId.decode(profileId.encode('share', { userId, style: 'aura' }))).toEqual({ action: 'share', userId, style: 'aura' });
		expect(profileId.decode(profileId.encode('birthdayForm', { from: 'fortune' }))).toEqual({ action: 'birthdayForm', from: 'fortune' });
		expect(profileId.decode(profileId.encode('announce', { next: 'off' }))).toEqual({ action: 'announce', next: 'off' });
		expect(avatarId.decode(avatarId.encode('show', { userId, kind: 'server', style: 'light' }))).toEqual({
			action: 'show',
			userId,
			kind: 'server',
			style: 'light'
		});
		expect(fortuneId.decode(fortuneId.encode('share', { pick: '12' }))).toEqual({ action: 'share', pick: '12' });
	});
});
