import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { deliveryId, weatherId } from '../discord/customIds.ts';
import { gameId } from '../features/games/discord/customIds.ts';
import { giveawayManageId, giveawaySetupId } from '../features/giveaway/discord/customIds.ts';
import { rolePanelManageId } from '../features/role-panels/discord/customIds.ts';
import { announceListId } from '../features/scheduled-messages/discord/customIds.ts';
import { ticketFormId } from '../features/tickets/discord/customIds.ts';
import { ttsDictionaryId, ttsVoiceId } from '../features/tts/discord/customIds.ts';
import { aiMemoryId, privacyId, profilePanelId } from '../features/user-data/discord/customIds.ts';

describe('panel custom id round trips', () => {
	it.each(['now', 'today', 'tomorrow', 'week'] as const)('weather keeps the %s scope', (scope) => {
		expect(weatherId.decode(weatherId.encode('scope', { scope }))).toEqual({ action: 'scope', scope });
	});

	it('modal forms carry a full UUID', () => {
		const formId = randomUUID();
		expect(ticketFormId.decode(ticketFormId.encode('text', { formId }))).toEqual({ action: 'text', formId });
		expect(gameId.decode(gameId.encode('guessForm', { formId }))).toEqual({ action: 'guessForm', formId });
		expect(ttsDictionaryId.decode(ttsDictionaryId.encode('form', { formId }))).toEqual({ action: 'form', formId });
		expect(ttsVoiceId.decode(ttsVoiceId.encode('form', { formId }))).toEqual({ action: 'form', formId });
		expect(profilePanelId.decode(profilePanelId.encode('form', { formId }))).toEqual({ action: 'form', formId });
	});

	it('every panel action decodes back to itself', () => {
		const ids = [
			[weatherId, ['refresh']],
			[deliveryId, ['refresh']],
			[gameId, ['ohaasaZodiac']],
			[giveawayManageId, ['list', 'select', 'create']],
			[giveawaySetupId, ['channel', 'start', 'edit', 'conditions', 'cancel', 'required', 'blocked', 'match', 'days', 'back']],
			[rolePanelManageId, ['select', 'list']],
			[announceListId, ['list', 'select', 'create']],
			[ttsDictionaryId, ['remove', 'add', 'prev', 'next', 'home']],
			[ttsVoiceId, ['select', 'create', 'edit', 'visibility', 'delete', 'list', 'home']],
			[privacyId, ['settings', 'account']],
			[aiMemoryId, ['open', 'toggle', 'clear', 'forget']],
			[profilePanelId, ['birthdaySet', 'birthdayClear', 'introSet', 'introClear', 'announce']]
		] as const;
		for (const [codec, actions] of ids) {
			for (const action of actions) expect(codec.decode((codec.encode as (action: string) => string)(action))).toEqual({ action });
		}
	});
});
