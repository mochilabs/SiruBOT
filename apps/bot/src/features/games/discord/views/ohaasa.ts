import { createContainer, emoji } from '@sirubot/utils';
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder, type ContainerBuilder } from 'discord.js';
import { profileId } from '../../../../lib/screenIds.ts';
import type { DailyHoroscope, HoroscopeData } from '../../../../services/types.ts';
import { ohaasaLuckyText } from '../../application/ohaasaCardPayload.ts';
import { ZODIAC_CHOICES } from '../../application/ohaasaService.ts';
import { fortuneId } from '../customIds.ts';

// 1월 별자리인 염소자리부터 달력 순서로 보여줘요
const CALENDAR_ORDER = [...ZODIAC_CHOICES.slice(9), ...ZODIAC_CHOICES.slice(0, 9)];

const compactDate = (raw: string) => /^(\d{4})(\d{2})(\d{2})$/.exec(raw.replace(/\//g, ''));

export function formatOhaasaDate(raw: string): string {
	const date = compactDate(raw);
	return date ? `${date[1]}/${date[2]}/${date[3]}` : raw;
}

function titleDate(raw: string): string {
	const date = compactDate(raw);
	return date ? `${Number(date[2])}월 ${Number(date[3])}일` : raw;
}

const sourceLine = (daily: DailyHoroscope) => `-# 출처: ${daily.source === 'ohaasa' ? '아사히 방송 오하아사' : 'TV 아사히'}`;

export function ohaasaSingleLines(daily: DailyHoroscope, target: HoroscopeData, hasCard: boolean): string[] {
	const heading = [`### ${emoji('crystal_ball')} 오늘의 오하아사 (${titleDate(daily.date)})`, `**${target.rank}위, ${target.zodiac.ko}**`];
	return [
		...(hasCard ? [] : heading),
		target.content || '오늘의 운세 정보가 없어요.',
		`${emoji('clover')} ${ohaasaLuckyText(target.lucky) || '럭키 정보 없음'}`,
		sourceLine(daily)
	];
}

export function ohaasaTopLines(daily: DailyHoroscope, hasCard: boolean): string[] {
	return [
		...(hasCard ? [] : [`### ${emoji('crystal_ball')} 오늘의 오하아사 TOP 3 (${titleDate(daily.date)})`]),
		...daily.horoscopes.slice(0, 3).map((item) => `**${item.rank}위, ${item.zodiac.ko}**\n${item.content || '정보 없음'}`),
		sourceLine(daily)
	];
}

export function ohaasaView(lines: string[], imageFilename: string | null) {
	const container = createContainer();
	if (imageFilename) {
		container.addMediaGalleryComponents((gallery) =>
			gallery.addItems((item) => item.setURL(`attachment://${imageFilename}`).setDescription('오늘의 운세 카드'))
		);
	}
	return container.addTextDisplayComponents((text) => text.setContent(lines.join('\n')));
}

export function addFortuneControls(view: ContainerBuilder, { pick, showBirthdayLink }: { pick: string; showBirthdayLink: boolean }) {
	const buttons = [
		new ButtonBuilder()
			.setCustomId(fortuneId.encode('share', { pick }))
			.setLabel('채널에 보여주기')
			.setEmoji(emoji('megaphone'))
			.setStyle(ButtonStyle.Secondary)
	];
	if (showBirthdayLink) {
		buttons.unshift(
			new ButtonBuilder()
				.setCustomId(profileId.encode('birthday', { from: 'fortune' }))
				.setLabel('생일 등록')
				.setEmoji(emoji('cake'))
				.setStyle(ButtonStyle.Secondary)
		);
	}
	return view
		.addActionRowComponents(
			new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
				new StringSelectMenuBuilder()
					.setCustomId(fortuneId.encode('pick'))
					.setPlaceholder('다른 별자리를 골라요')
					.addOptions(
						{ label: '오늘의 TOP 3', value: 'top', emoji: emoji('trophy'), default: pick === 'top' },
						...CALENDAR_ORDER.map(({ ko, code }) => ({ label: ko, value: code, default: pick === code }))
					)
			)
		)
		.addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(buttons));
}

export function addSharedFortuneControls(view: ContainerBuilder, sharerId: string) {
	return view
		.addTextDisplayComponents((text) => text.setContent(`<@${sharerId}> 님이 보여줬어요.`))
		.addActionRowComponents(
			new ActionRowBuilder<ButtonBuilder>().addComponents(
				new ButtonBuilder()
					.setCustomId(fortuneId.encode('open'))
					.setLabel('나도 볼래요')
					.setEmoji(emoji('crystal_ball'))
					.setStyle(ButtonStyle.Secondary)
			)
		);
}
