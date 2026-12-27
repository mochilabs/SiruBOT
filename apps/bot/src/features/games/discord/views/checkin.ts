import { createContainer, emoji, emojiProgressBar, type AppEmojiFallbackKey } from '@sirubot/utils';
import { kstParts } from '@sirubot/utils/kst';
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, escapeMarkdown } from 'discord.js';
import { profileId } from '../../../../lib/screenIds.ts';
import { fitName, lineNumber } from '../../../../lib/text.ts';
import { isBadgeDay, nextBadge, streakBadge, type CheckinMonth } from '../../application/attendance.ts';
import { checkinId, fortuneId } from '../customIds.ts';

const NAME_WIDTH = 30;
const BADGE_TITLES: Record<number, string> = { 7: '일주일', 30: '한 달', 100: '100일', 365: '1년' };
const BADGE_CHEERS: Record<number, string> = {
	7: '꾸준함이 무기예요.',
	30: '진짜 대단해요.',
	100: '전설이에요.',
	365: '이건 인간이 아니에요.'
};

const button = (customId: string, label: string, icon?: AppEmojiFallbackKey) => {
	const built = new ButtonBuilder().setCustomId(customId).setLabel(label).setStyle(ButtonStyle.Secondary);
	return icon ? built.setEmoji(emoji(icon)) : built;
};
const joinButton = (label: string) => button(checkinId.encode('join'), label).setStyle(ButtonStyle.Primary);
const calendarButton = () => button(checkinId.encode('calendar'), '내 달력', 'calendar');
const rankingButton = () => button(checkinId.encode('ranking'), '서버 순위', 'trophy');

function view(lines: string[], ...rows: ButtonBuilder[][]) {
	return createContainer()
		.addTextDisplayComponents((text) => text.setContent(lines.join('\n')))
		.addActionRowComponents(rows.map((row) => new ActionRowBuilder<ButtonBuilder>().addComponents(row)));
}

function badgeProgress(streak: number): string[] {
	const goal = nextBadge(streak);
	return goal === null ? [] : [emojiProgressBar(streak / goal), `-# ${streakBadge(goal)} ${goal}일 배지까지 ${goal - streak}일 남았어요`];
}

const streakTitle = (streak: number) => (streak === 1 ? '첫날 출석했어요!' : `${streak}일 연속 출석!`);

/** 채널에 올리는 출석 카드예요. */
export function checkinView({ userId, streak, previousBest }: { userId: string; streak: number; previousBest: number }) {
	const lines = (): string[] => {
		if (isBadgeDay(streak)) {
			const goal = nextBadge(streak);
			return [
				`## ${streakBadge(streak)} ${BADGE_TITLES[streak]} 연속 출석!`,
				`<@${userId}> 님, ${BADGE_CHEERS[streak]}`,
				...(goal === null ? [] : [`-# 다음은 ${streakBadge(goal)} ${goal}일 배지예요`])
			];
		}
		if (streak === 1 && previousBest > 0) {
			return [
				`### ${emoji('sprout')} 오늘부터 다시 1일째예요`,
				`<@${userId}> 님, 다시 와서 반가워요. 가장 길게 이어 간 기록은 **${previousBest}일**이에요.`,
				...badgeProgress(streak)
			];
		}
		return [`### ${emoji('success')} ${streakTitle(streak)}`, `<@${userId}> 님, 오늘도 출석했어요.`, ...badgeProgress(streak)];
	};
	return view(lines(), [joinButton('나도 출석'), calendarButton(), rankingButton()]);
}

/** [나도 출석]을 누른 사람만 봐요. */
export function joinedView(streak: number) {
	return view(
		[`### ${emoji('success')} ${streak === 1 ? '나도 출석했어요!' : `나도 ${streakTitle(streak)}`}`, ...badgeProgress(streak)],
		[calendarButton(), rankingButton()]
	);
}

export function alreadyCheckedInView(streak: number) {
	return view(
		[`### ${emoji('calendar')} 오늘은 이미 출석했어요`, `지금 **${streak}일 연속**이에요. 밤 12시가 지나면 다시 출석할 수 있어요.`],
		[calendarButton(), rankingButton()]
	);
}

const monthKey = (year: number, month: number) => year * 100 + month + 1;
const monthLabel = (year: number, month: number) => (year === kstParts().year ? `${month + 1}월` : `${year}년 ${month + 1}월`);

function calendarGrid({ year, month, days, lastDay }: CheckinMonth): string {
	const checked = new Set(days);
	const cells = Array.from({ length: new Date(Date.UTC(year, month, 1)).getUTCDay() }, () => emoji('pad'));
	for (let day = 1; day <= lastDay; day++) cells.push(emoji(checked.has(day) ? 'success' : 'status_off'));
	const weeks: string[] = [];
	for (let start = 0; start < cells.length; start += 7) weeks.push(cells.slice(start, start + 7).join(' '));
	return weeks.join('\n');
}

export function calendarView(data: CheckinMonth, { showFortuneLink }: { showFortuneLink: boolean }) {
	const { year, month, days, streak, best } = data;
	const label = monthLabel(year, month);
	const previous = new Date(Date.UTC(year, month - 1, 1));
	const next = new Date(Date.UTC(year, month + 1, 1));
	const turn = (to: Date, icon: 'page_prev' | 'page_next', enabled: boolean) =>
		button(
			checkinId.encode('month', { month: monthKey(to.getUTCFullYear(), to.getUTCMonth()) }),
			monthLabel(to.getUTCFullYear(), to.getUTCMonth()),
			icon
		).setDisabled(!enabled);
	return view(
		[
			`### ${emoji('calendar')} ${days.length > 0 ? `${label}에 ${days.length}일 출석했어요` : `${label}에는 출석하지 않았어요`}`,
			calendarGrid(data),
			'-# 한 줄이 일요일부터 토요일까지예요',
			`지금 **${streak}일 연속**, 가장 길 때 ${best}일`
		],
		[turn(previous, 'page_prev', data.hasEarlier), turn(next, 'page_next', !data.isCurrent), rankingButton()],
		[
			...(showFortuneLink ? [button(fortuneId.encode('open'), '오늘의 운세', 'crystal_ball')] : []),
			button(profileId.encode('open'), '내 프로필', 'id')
		]
	);
}

export function rankingView({ top, me }: { top: { name: string; streak: number }[]; me: { rank: number; streak: number } | null }) {
	if (top.length === 0) {
		return view(
			[`### ${emoji('trophy')} 아직 순위가 없어요`, '지금 출석을 이어 가는 멤버가 없어요. 첫 번째가 되어 보세요.'],
			[joinButton('출석하기')]
		);
	}
	return view(
		[
			`### ${emoji('trophy')} 이 서버의 연속 출석 순위`,
			...top.map(({ name, streak }, index) => `${lineNumber(index + 1)} **${escapeMarkdown(fitName(name, NAME_WIDTH))}** ${streak}일`),
			me ? `-# 나는 ${me.rank}위, ${me.streak}일이에요` : '-# 오늘 출석하면 나도 순위에 들어가요'
		],
		[calendarButton()]
	);
}
