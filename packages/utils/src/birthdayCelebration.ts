import { z } from 'zod';
import { DAY_MS, kstDayKey, kstParts, kstToUtc } from './kst.js';
import { DEFAULT_GREETINGS, GREETING_TEMPLATES, greetingConfigInputSchema, type GreetingConfig, type GreetingKind } from './memberGreeting.js';
import { nullableSnowflakeSchema } from './snowflake.js';

export const BIRTHDAY_DAILY_KIND = 'birthday_daily';
export const BIRTHDAY_DEFAULT_SEND_TIME = '09:00';
export const BIRTHDAY_NAMES_SHOWN = 3;
const DISPLAY_NAME_MAX = 64;

export type GreetingCardKind = GreetingKind | 'birthday';

export interface KstDate {
	year: number;
	month: number;
	day: number;
}

export function kstDateOf(date: Date): KstDate {
	const { year, month, day } = kstParts(date);
	return { year, month: month + 1, day };
}

export function kstDateString(date: Date): string {
	return kstDayKey(date);
}

export function isLeapYear(year: number): boolean {
	return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/** Feb 29 birthdays are celebrated on Feb 28 in non-leap years, so that day also returns 2/29. */
export function birthdayDatesFor(today: KstDate): { month: number; day: number }[] {
	const dates = [{ month: today.month, day: today.day }];
	if (today.month === 2 && today.day === 28 && !isLeapYear(today.year)) dates.push({ month: 2, day: 29 });
	return dates;
}

export function isBirthdayToday(month: number, day: number, today: KstDate): boolean {
	return birthdayDatesFor(today).some((date) => date.month === month && date.day === day);
}

const SEND_TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

export const sendTimeSchema = z.string().regex(SEND_TIME_PATTERN, 'HH:MM 형식으로 입력해 주세요 (예: 09:00).');

export function parseSendTime(time: string): number | null {
	const match = SEND_TIME_PATTERN.exec(time);
	return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

export function sendAtOnKstDate(date: KstDate, sendTime: string): Date {
	const minutes = parseSendTime(sendTime) ?? parseSendTime(BIRTHDAY_DEFAULT_SEND_TIME)!;
	return kstToUtc(date.year, date.month - 1, date.day, 0, minutes);
}

export function nextSendAt(now: Date, sendTime: string): Date {
	const today = sendAtOnKstDate(kstDateOf(now), sendTime);
	return today.getTime() > now.getTime() ? today : new Date(today.getTime() + DAY_MS);
}

export function nextDailyRun(ranAt: Date, now: Date, sendTime: string): Date {
	const next = sendAtOnKstDate(kstDateOf(new Date(ranAt.getTime() + DAY_MS)), sendTime);
	return next.getTime() > now.getTime() ? next : nextSendAt(now, sendTime);
}

export function firstActiveDate(now: Date): string {
	return kstDateString(new Date(now.getTime() + DAY_MS));
}

export interface CelebrationGate {
	today: string;
	activeFrom: string | null;
	lastCelebratedOn: string | null;
}

export function shouldCelebrate(gate: CelebrationGate): boolean {
	if (gate.activeFrom && gate.today < gate.activeFrom) return false;
	return gate.lastCelebratedOn !== gate.today;
}

export function formatBirthdayNames(names: readonly string[]): string {
	const shown = names.slice(0, BIRTHDAY_NAMES_SHOWN);
	const rest = names.length - shown.length;
	let text = shown.join(', ') + (rest > 0 ? ` 외 ${rest}명` : '');
	if (text.length > DISPLAY_NAME_MAX) text = `${text.slice(0, DISPLAY_NAME_MAX - 1)}…`;
	return text;
}

function buildDefaultBirthdayCard(): GreetingConfig {
	const template = GREETING_TEMPLATES.find((item) => item.id === 'confetti-party');
	const image = structuredClone(template?.image ?? DEFAULT_GREETINGS.welcome.image!);
	image.background = { presetId: 'birthday', dataUri: null };
	for (const layer of image.layers) {
		if (layer.type !== 'text') continue;
		if (layer.id === 'title') layer.text = '{유저이름} 님 생일 축하해요!';
		if (layer.id === 'subtitle') layer.text = '{서버}에서 함께 축하해요';
	}
	return {
		version: 2,
		enabled: false,
		channelId: null,
		template: '오늘은 {유저}님의 생일이에요. 다 같이 축하해 주세요!',
		useImage: true,
		layout: 'container',
		accentColor: null,
		image
	};
}

export const DEFAULT_BIRTHDAY_CARD: GreetingConfig = buildDefaultBirthdayCard();

export const DEFAULT_CARD_CONFIGS: Record<GreetingCardKind, GreetingConfig> = {
	...DEFAULT_GREETINGS,
	birthday: DEFAULT_BIRTHDAY_CARD
};

export interface BirthdaySettings {
	card: GreetingConfig;
	sendTime: string;
	roleId: string | null;
	activeFrom: string | null;
}

export const birthdaySettingsInputSchema = z.object({
	card: greetingConfigInputSchema,
	sendTime: sendTimeSchema,
	roleId: nullableSnowflakeSchema
});
export type BirthdaySettingsInput = z.infer<typeof birthdaySettingsInputSchema>;

export const BIRTHDAY_SETTINGS_DEFAULTS: BirthdaySettings = {
	card: DEFAULT_BIRTHDAY_CARD,
	sendTime: BIRTHDAY_DEFAULT_SEND_TIME,
	roleId: null,
	activeFrom: null
};

export function nextActiveFrom(previous: { enabled: boolean; activeFrom: string | null }, nextEnabled: boolean, now: Date): string | null {
	if (!nextEnabled) return null;
	return previous.enabled && previous.activeFrom ? previous.activeFrom : firstActiveDate(now);
}
