import { defineCustomId, field } from '../../../lib/customId.ts';
import { FORTUNE_PICKS } from '../application/ohaasaService.ts';

// diceAgain의 modifier는 보정값에 100을 더해 음수를 피해요
// pick: 0=가위, 1=바위, 2=보
export const gameId = defineCustomId({
	namespace: 'game',
	version: 1,
	actions: {
		rps: { pick: field.uint({ maxDigits: 1 }) },
		rpsAgain: {},
		diceAgain: {
			count: field.uint({ maxDigits: 2 }),
			sides: field.uint({ maxDigits: 4 }),
			modifier: field.uint({ maxDigits: 3 }),
			userId: field.snowflake()
		},
		guessOpen: {},
		guessStart: {},
		guessForm: { formId: field.token({ maxLength: 36 }) }
	}
});

export const fortuneId = defineCustomId({
	namespace: 'fortune',
	version: 1,
	actions: { open: {}, pick: {}, share: { pick: field.oneOf(FORTUNE_PICKS) } }
});
