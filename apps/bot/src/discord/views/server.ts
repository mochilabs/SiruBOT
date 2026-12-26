import { createContainer, createThumbnail, emoji } from '@sirubot/utils';
import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	escapeMarkdown,
	GuildPremiumTier,
	MediaGalleryBuilder,
	MediaGalleryItemBuilder,
	time,
	TimestampStyles,
	type ContainerBuilder,
	type Guild
} from 'discord.js';
import { helpId } from '../customIds.ts';
import { countChannels } from './botInfo.ts';

const BOOST_LEVELS: Record<GuildPremiumTier, { label: string; next: number | null }> = {
	[GuildPremiumTier.None]: { label: '레벨 없음', next: 7 },
	[GuildPremiumTier.Tier1]: { label: '레벨 1', next: 14 },
	[GuildPremiumTier.Tier2]: { label: '레벨 2', next: 30 },
	[GuildPremiumTier.Tier3]: { label: '레벨 3', next: null }
};
const VERIFICATION_LABELS = ['없음', '낮음', '보통', '높음', '최고'];
const CONTENT_FILTER_LABELS = ['없음', '역할 없는 멤버만', '모든 멤버'];

function boostLine({ premiumTier, premiumSubscriptionCount }: Guild): string {
	const { label, next } = BOOST_LEVELS[premiumTier];
	const boosts = premiumSubscriptionCount ?? 0;
	const left = next === null ? '최고 레벨' : `다음 레벨까지 ${Math.max(0, next - boosts)}개`;
	return `${emoji('sparkle')} 부스트 ${boosts}개, ${label}, ${left}`;
}

function serverLines(guild: Guild): string[] {
	const channels = countChannels(guild.channels.cache.values());
	const createdAt = new Date(guild.createdTimestamp);
	const lines = [
		`### ${emoji('house')} ${escapeMarkdown(guild.name)}`,
		`${emoji('crown')} 소유자 <@${guild.ownerId}>`,
		`${emoji('calendar')} 만든 날 ${time(createdAt, TimestampStyles.LongDate)} (${time(createdAt, TimestampStyles.RelativeTime)})`,
		`${emoji('people')} 멤버 ${guild.memberCount.toLocaleString()}명, 역할 ${guild.roles.cache.size}개, 최고 역할 <@&${guild.roles.highest.id}>`,
		`${emoji('speech')} 텍스트 채널 ${channels.text}개, 음성 채널 ${channels.voice}개`,
		`${emoji('smile')} 이모지 ${guild.emojis.cache.size}개, 스티커 ${guild.stickers.cache.size}개`,
		boostLine(guild),
		`${emoji('shield')} 인증 ${VERIFICATION_LABELS[guild.verificationLevel]}, 관리자 2단계 인증 ${guild.mfaLevel === 1 ? '필수' : '선택'}, 콘텐츠 필터 ${CONTENT_FILTER_LABELS[guild.explicitContentFilter]}`
	];
	if (guild.afkChannelId) lines.push(`${emoji('sleep')} 잠수 채널 <#${guild.afkChannelId}>, ${guild.afkTimeout / 60}분 뒤 이동`);
	return [...lines, `-# 서버 ID ${guild.id}, 기본 언어 ${guild.preferredLocale}`];
}

export function serverInfoView(guild: Guild): ContainerBuilder {
	const view = createContainer();
	const content = serverLines(guild).join('\n');
	const iconUrl = guild.iconURL({ size: 256 });
	const bannerUrl = guild.bannerURL({ size: 1024 });
	if (iconUrl) {
		view.addSectionComponents((section) =>
			section.addTextDisplayComponents((text) => text.setContent(content)).setThumbnailAccessory(createThumbnail(iconUrl))
		);
	} else view.addTextDisplayComponents((text) => text.setContent(content));
	if (bannerUrl) view.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(bannerUrl)));
	return view.addActionRowComponents(
		new ActionRowBuilder<ButtonBuilder>().addComponents(
			new ButtonBuilder().setCustomId(helpId.encode('info')).setLabel('봇 정보로').setStyle(ButtonStyle.Secondary)
		)
	);
}
