import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ButtonBuilder, ButtonStyle } from 'discord.js';
import { describe, expect, it } from 'vitest';
import { listRow } from './listRow.ts';

const SRC_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const action = (id: string) => new ButtonBuilder().setCustomId(id).setLabel(id).setStyle(ButtonStyle.Secondary);
const build = (page: number, pages: number, actions = [action('a'), action('b'), action('c')]) =>
	listRow({ page, pages, turnId: (target, direction) => `${direction}-${target}`, actions }).toJSON().components as {
		custom_id: string;
		disabled?: boolean;
	}[];

/** 달을 넘기는 출석 달력과, 쪽 번호를 눌러 이동하는 고정 패널은 목록 화면이 아니에요. */
const OTHER_LAYOUTS = ['features/games/discord/views/checkin.ts', 'features/music/discord/views/controller.ts'];

describe('listRow', () => {
	it('화살표 두 개 뒤에 버튼을 놓고, 양 끝에서는 화살표를 꺼요', () => {
		expect(build(1, 3).map(({ custom_id, disabled }) => [custom_id, disabled ?? false])).toEqual([
			['prev-0', true],
			['next-2', false],
			['a', false],
			['b', false],
			['c', false]
		]);
		expect(build(3, 3)[1]!.disabled).toBe(true);
	});

	it('한 쪽뿐이면 화살표를 빼고, 버튼이 네 개면 막아요', () => {
		expect(build(1, 1)).toHaveLength(3);
		expect(() => build(1, 1, ['a', 'b', 'c', 'd'].map(action))).toThrow(RangeError);
	});

	it('번호 버튼은 화살표 사이에 들어가고, 그만큼 버튼을 덜 받아요', () => {
		const jump = (actions: ButtonBuilder[]) =>
			listRow({ page: 2, pages: 9, turnId: (_page, direction) => direction, jumpId: 'jump', actions }).toJSON().components;
		expect(jump([action('a')])).toMatchObject([
			{ custom_id: 'prev' },
			{ custom_id: 'jump', label: '2/9' },
			{ custom_id: 'next' },
			{ custom_id: 'a' }
		]);
		expect(() => jump([action('a'), action('b'), action('c')])).toThrow(RangeError);
	});

	it('목록 화면은 쪽 넘기는 버튼을 따로 만들지 않아요', () => {
		const offenders = readdirSync(SRC_ROOT, { recursive: true, encoding: 'utf8' })
			.map((file) => file.split(path.sep).join('/'))
			.filter((file) => file.endsWith('.ts') && !file.endsWith('.test.ts') && file !== 'lib/listRow.ts' && !OTHER_LAYOUTS.includes(file))
			.filter((file) => /'page_(?:prev|next)'/.test(readFileSync(path.join(SRC_ROOT, file), 'utf8')));
		expect(offenders).toEqual([]);
	});
});
