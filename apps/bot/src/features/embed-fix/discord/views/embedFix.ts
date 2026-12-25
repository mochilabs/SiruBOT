import { createContainer, createThumbnail, emoji, type EmbedFixResult, type EmbedFixSite } from '@sirubot/utils';
import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	type ContainerBuilder,
	MediaGalleryBuilder,
	MediaGalleryItemBuilder,
	SectionBuilder,
	TextDisplayBuilder
} from 'discord.js';

const CARD_TEXT_MAX = 1_000;
const CARD_IMAGE_MAX = 10;

const OG_CARD_SITES = {
	instagram: { fallbackTitle: 'Instagram 게시물', icon: 'frame' },
	tiktok: { fallbackTitle: 'TikTok 영상', icon: 'film' },
	reddit: { fallbackTitle: 'Reddit 게시물', icon: 'speech' },
	pixiv: { fallbackTitle: 'Pixiv 작품', icon: 'palette' },
	threads: { fallbackTitle: 'Threads 게시물', icon: 'speech' }
} as const;
type OgCardSiteKey = keyof typeof OG_CARD_SITES;

const SITE_ACCENT_COLORS: Record<EmbedFixSite, string> = {
	x: '#1DA1F2',
	instagram: '#E1306C',
	booth: '#FC4F4F',
	tiktok: '#FE2C55',
	reddit: '#FF4500',
	pixiv: '#0096FA',
	threads: '#000000'
};

export function embedFixCard(result: EmbedFixResult): ContainerBuilder | null {
	if (result.site === 'x') return buildXCard(result);
	if (result.site === 'booth') return boothCard(result);
	return result.site in OG_CARD_SITES ? buildOgCard(result, result.site) : null;
}

function buildOgCard(result: EmbedFixResult, site: OgCardSiteKey): ContainerBuilder | null {
	if (!result.sourceUrl) return null;
	const { fallbackTitle, icon } = OG_CARD_SITES[site];
	const container = createContainer(SITE_ACCENT_COLORS[site]).addTextDisplayComponents(
		new TextDisplayBuilder().setContent(`### ${emoji(icon)} ${result.title || fallbackTitle}`)
	);
	addDescriptionBlock(container, result.description);
	addTranslationBlock(container, result.translatedTitle, result.translatedDescription);
	addImageGallery(container, [...(result.videoUrl ? [result.videoUrl] : []), ...(result.images ?? [])]);
	return container.addActionRowComponents(sourceRow('원문', result.sourceUrl));
}

function buildXCard(result: EmbedFixResult): ContainerBuilder | null {
	if (!result.sourceUrl) return null;
	const container = createContainer(SITE_ACCENT_COLORS[result.site]);

	const headerComponents = [
		new TextDisplayBuilder().setContent(`**${result.authorName ?? 'X 게시물'}**`),
		...(result.authorHandle ? [new TextDisplayBuilder().setContent(`-# @${result.authorHandle}`)] : [])
	];
	if (result.authorAvatar) {
		container.addSectionComponents(
			new SectionBuilder().addTextDisplayComponents(...headerComponents).setThumbnailAccessory(createThumbnail(result.authorAvatar))
		);
	} else {
		container.addTextDisplayComponents(...headerComponents);
	}

	addDescriptionBlock(container, result.description);
	addTranslationBlock(container, result.translatedTitle, result.translatedDescription);
	addImageGallery(container, result.images);

	const stats = `-# ${emoji('speech')} ${result.replyCount ?? 0}  ${emoji('repeat')} ${result.retweetCount ?? 0}  ${emoji('heart')} ${result.likeCount ?? 0}${
		result.createdAt ? `  <t:${result.createdAt}:R>` : ''
	}`;
	container.addSectionComponents(
		new SectionBuilder()
			.addTextDisplayComponents(new TextDisplayBuilder().setContent(stats))
			.setButtonAccessory(buildSourceButton(result.sourceUrl))
	);
	return container;
}

/** 번역한 제목과 가격을 먼저 보여주고, 원래 제목은 작게 남겨요. */
export function boothCard(result: EmbedFixResult): ContainerBuilder | null {
	if (!result.sourceUrl || !result.title) return null;
	const image = result.images?.[0];
	const container = createContainer(SITE_ACCENT_COLORS[result.site]);

	const heading = new TextDisplayBuilder().setContent(
		[
			`### ${emoji('bag')} ${result.translatedTitle || result.title}`,
			...(result.price ? [`**${result.price}**`] : []),
			...(result.translatedTitle ? [`-# ${result.title}`] : [])
		].join('\n')
	);
	if (image) {
		container.addSectionComponents(new SectionBuilder().addTextDisplayComponents(heading).setThumbnailAccessory(createThumbnail(image)));
	} else {
		container.addTextDisplayComponents(heading);
	}

	addDescriptionBlock(container, result.translatedDescription || result.description);
	addImageGallery(container, result.images?.slice(1));
	return container.addActionRowComponents(sourceRow('BOOTH에서 보기', result.sourceUrl));
}

function addDescriptionBlock(container: ContainerBuilder, description: string | undefined): void {
	if (!description || description.length === 0) return;
	const text = description.length > CARD_TEXT_MAX ? `${description.slice(0, CARD_TEXT_MAX - 1)}…` : description;
	container.addTextDisplayComponents(new TextDisplayBuilder().setContent(text));
}

function addTranslationBlock(container: ContainerBuilder, translatedTitle: string | undefined, translatedDescription: string | undefined): void {
	const lines: string[] = [];
	if (translatedTitle && translatedTitle.length > 0) {
		lines.push(`**${translatedTitle}**`);
	}
	if (translatedDescription && translatedDescription.length > 0) {
		const text = translatedDescription.length > CARD_TEXT_MAX ? `${translatedDescription.slice(0, CARD_TEXT_MAX - 1)}…` : translatedDescription;
		lines.push(text);
	}
	if (lines.length === 0) return;
	container.addTextDisplayComponents(new TextDisplayBuilder().setContent(`-# ${emoji('globe')} 번역\n${lines.join('\n')}`));
}

function buildSourceButton(url: string): ButtonBuilder {
	return new ButtonBuilder().setLabel('원문 보기').setStyle(ButtonStyle.Link).setURL(url);
}

function sourceRow(label: string, url: string): ActionRowBuilder<ButtonBuilder> {
	return new ActionRowBuilder<ButtonBuilder>().addComponents(
		new ButtonBuilder().setLabel(label).setEmoji(emoji('link')).setStyle(ButtonStyle.Link).setURL(url)
	);
}

function addImageGallery(container: ContainerBuilder, images: string[] | undefined): void {
	if (!images || images.length === 0) return;
	const gallery = new MediaGalleryBuilder();
	for (const url of images.slice(0, CARD_IMAGE_MAX)) gallery.addItems(new MediaGalleryItemBuilder().setURL(url));
	container.addMediaGalleryComponents(gallery);
}
