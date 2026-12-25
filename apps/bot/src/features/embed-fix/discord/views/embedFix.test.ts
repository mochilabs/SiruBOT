import { ComponentType } from 'discord.js';
import { describe, expect, it } from 'vitest';
import { embedFixCard } from './embedFix.ts';

const parts = (result: Parameters<typeof embedFixCard>[0]) => embedFixCard(result)!.toJSON().components;

describe('embedFixCard', () => {
	it('Instagram은 아이콘과 계정 이름을 제목으로 두고 원문 버튼을 맨 아래에 둬요', () => {
		const card = parts({
			site: 'instagram',
			mode: 'card',
			title: '하늘 사진관',
			description: '겨울 바다 다녀왔어요.',
			images: ['https://example.com/a.jpg'],
			sourceUrl: 'https://www.instagram.com/p/abcde/'
		});
		expect(card[0]).toMatchObject({ content: '### 🖼️ 하늘 사진관' });
		expect(card.at(-1)).toMatchObject({ type: ComponentType.ActionRow, components: [{ label: '원문' }] });
	});

	it('제목이 없으면 어느 사이트 글인지 적어요', () => {
		expect(parts({ site: 'tiktok', mode: 'card', sourceUrl: 'https://www.tiktok.com/@a/video/12345' })[0]).toMatchObject({
			content: '### 🎬 TikTok 영상'
		});
	});

	it('BOOTH는 번역한 제목과 가격을 먼저, 원래 제목을 작게 보여줘요', () => {
		const card = parts({
			site: 'booth',
			mode: 'card',
			title: '冬の猫ステッカーセット',
			translatedTitle: '겨울 고양이 스티커 세트',
			price: '¥ 800',
			images: ['https://example.com/a.jpg'],
			sourceUrl: 'https://booth.pm/ko/items/1'
		});
		expect(card[0]).toMatchObject({
			type: ComponentType.Section,
			components: [{ content: '### 👜 겨울 고양이 스티커 세트\n**¥ 800**\n-# 冬の猫ステッカーセット' }]
		});
		expect(card.at(-1)).toMatchObject({ components: [{ label: 'BOOTH에서 보기' }] });
	});

	it('번역과 가격이 없으면 원래 제목만 보여줘요', () => {
		expect(parts({ site: 'booth', mode: 'card', title: '스티커', sourceUrl: 'https://booth.pm/ko/items/1' })[0]).toMatchObject({
			content: '### 👜 스티커'
		});
	});
});
