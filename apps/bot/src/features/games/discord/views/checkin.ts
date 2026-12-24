import { createContainer, emoji } from '@sirubot/utils';
import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import { profileId } from '../../../../lib/screenIds.ts';
import { streakBadge } from '../../application/gameRecords.ts';
import { fortuneId } from '../customIds.ts';

function milestone(streak: number): string | null {
	switch (streak) {
		case 7:
			return `일주일 연속 출석! 꾸준함이 무기예요 ${emoji('fire')}`;
		case 30:
			return `한 달 연속 출석! 진짜 대단해요 ${emoji('flash')}`;
		case 100:
			return `100일 연속 출석! 전설이에요 ${emoji('crown')}`;
		case 365:
			return `1년 연속 출석! 이건 인간이 아니에요 ${emoji('gem')}`;
		default:
			return null;
	}
}

export function checkinView(options: { userId: string; streak: number; alreadyCheckedIn: boolean; showFortuneLink: boolean }) {
	const { userId, streak, alreadyCheckedIn, showFortuneLink } = options;
	const lines = [
		alreadyCheckedIn ? `### ${emoji('calendar')} 오늘은 이미 출석했어요` : `### ${emoji('success')} 출석 완료!`,
		`<@${userId}> 님, ${streakBadge(streak)} **${streak}일 연속** 출석 중이에요!`
	];
	const cheer = alreadyCheckedIn ? null : milestone(streak);
	if (cheer) lines.push(`${emoji('party')} ${cheer}`);

	const button = (customId: string, label: string) => new ButtonBuilder().setCustomId(customId).setLabel(label).setStyle(ButtonStyle.Secondary);
	const buttons = [button(profileId.encode('open'), '내 프로필').setEmoji(emoji('id'))];
	if (showFortuneLink) buttons.unshift(button(fortuneId.encode('open'), '오늘의 운세').setEmoji(emoji('crystal_ball')));
	return createContainer()
		.addTextDisplayComponents((text) => text.setContent(lines.join('\n')))
		.addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(buttons));
}
