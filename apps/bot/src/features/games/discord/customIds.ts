import { defineCustomId, field } from '../../../lib/customId.ts';
import { FORTUNE_PICKS } from '../application/ohaasaService.ts';

// 주사위의 modifier는 보정값에 100을 더해 음수를 피해요
// pick: 0=가위, 1=바위, 2=보
const diceFields = {
	count: field.uint({ maxDigits: 2 }),
	sides: field.uint({ maxDigits: 4 }),
	modifier: field.uint({ maxDigits: 3 })
};

export const gameId = defineCustomId({
	namespace: 'game',
	version: 1,
	actions: {
		rps: { pick: field.uint({ maxDigits: 1 }) },
		rpsAgain: {},
		diceOpen: {},
		diceRoll: diceFields,
		diceEdit: diceFields,
		diceForm: diceFields,
		// 이미 채널에 올라가 있는 예전 카드의 [다시 굴리기]
		diceAgain: { ...diceFields, userId: field.snowflake() },
		guessOpen: {},
		guessStart: {},
		guessForm: { formId: field.token({ maxLength: 36 }) }
	}
});

export const checkinId = defineCustomId({
	namespace: 'checkin',
	version: 1,
	actions: {
		join: {},
		calendar: {},
		/** month는 202612처럼 연도와 달을 붙인 수예요. */
		month: { month: field.uint({ maxDigits: 6 }) },
		ranking: {}
	}
});

export const fortuneId = defineCustomId({
	namespace: 'fortune',
	version: 1,
	actions: { open: {}, pick: {}, share: { pick: field.oneOf(FORTUNE_PICKS) } }
});
