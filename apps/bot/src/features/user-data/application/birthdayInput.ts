import { emoji } from '@sirubot/utils';
import { isValidBirthday } from '@sirubot/utils/birthday';
import { AppError } from '../../../lib/appError.ts';

/** 두 칸을 모두 비우면 생일을 지운다는 뜻이라 null을 돌려줘요. */
export function parseBirthdayInput(monthText: string, dayText: string): { month: number; day: number } | null {
	const texts = [monthText.trim(), dayText.trim()];
	if (texts.every((text) => text === '')) return null;
	if (texts.includes('')) {
		throw new AppError('invalid_input', `${emoji('error')} 월과 일을 모두 입력해 주세요. 생일을 지우려면 두 칸을 모두 비워 주세요.`, {
			ephemeral: true
		});
	}
	const [month, day] = texts.map((text) => (/^\d{1,2}$/.test(text) ? Number(text) : Number.NaN)) as [number, number];
	if (!isValidBirthday(month, day)) {
		throw new AppError('invalid_input', `${emoji('error')} 없는 날짜예요. 3월 14일이면 3과 14처럼 숫자만 입력해 주세요.`, { ephemeral: true });
	}
	return { month, day };
}
