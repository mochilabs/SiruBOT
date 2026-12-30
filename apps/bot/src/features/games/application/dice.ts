import { emoji } from '@sirubot/utils';
import { AppError } from '../../../lib/appError.ts';

export interface DiceRoll {
	count: number;
	sides: number;
	modifier: number;
}

export const DICE_LIMITS = { count: 20, sides: 1000, modifier: 100 } as const;
export const DEFAULT_DICE: DiceRoll = { count: 1, sides: 6, modifier: 0 };

const FORMULA_PATTERN = /^(\d+)?d(\d+)(?:([+-])(\d+))?$/i;

export function assertDiceRange(roll: DiceRoll): DiceRoll {
	const { count, sides, modifier } = DICE_LIMITS;
	if (roll.count < 1 || roll.count > count || roll.sides < 2 || roll.sides > sides || Math.abs(roll.modifier) > modifier) {
		throw new AppError(
			'invalid_input',
			`${emoji('error')} 주사위는 \`1~${count}\`개, 면은 \`2~${sides}\`, 더하거나 빼는 수는 \`${modifier}\`까지 쓸 수 있어요.`,
			{ ephemeral: true }
		);
	}
	return roll;
}

export function parseDiceFormula(text: string): DiceRoll {
	const match = FORMULA_PATTERN.exec(text.replace(/\s+/g, ''));
	if (!match) {
		throw new AppError('invalid_input', `${emoji('error')} 주사위를 읽지 못했어요. \`1d6\`, \`2d6+3\`, \`1d100\`처럼 입력해 주세요.`, {
			ephemeral: true
		});
	}
	const [, count, sides, sign, amount] = match;
	const modifier = Number(amount ?? 0);
	return assertDiceRange({ count: Number(count ?? 1), sides: Number(sides), modifier: sign === '-' && modifier > 0 ? -modifier : modifier });
}

export function formatDiceFormula({ count, sides, modifier }: DiceRoll): string {
	const tail = modifier === 0 ? '' : modifier > 0 ? `+${modifier}` : String(modifier);
	return `${count}d${sides}${tail}`;
}

export function rollDice(roll: DiceRoll): number[] {
	return Array.from({ length: roll.count }, () => Math.floor(Math.random() * roll.sides) + 1);
}
