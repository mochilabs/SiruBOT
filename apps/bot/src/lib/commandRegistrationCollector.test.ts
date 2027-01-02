import { Command, container } from '@sapphire/framework';
import { COMMAND_NAMES, CONTEXT_MENU_NAMES } from '@sirubot/utils/commandNames';
import {
	ApplicationCommandOptionType,
	ApplicationCommandType,
	PermissionFlagsBits,
	type RESTPostAPIChatInputApplicationCommandsJSONBody,
	type RESTPostAPIContextMenuApplicationCommandsJSONBody
} from 'discord.js';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { collectPieces, SRC_ROOT } from '../core/pieceScan.testing.ts';
import { CommandRegistrationCollector, type CollectedCommand } from './commandRegistrationCollector.ts';
import { makeTestConfig } from './config.testing.ts';
import { setConfigForTesting } from './config.ts';

const DEV_GUILD_ID = '999000000000000001';

async function collectAllRealCommands(): Promise<CollectedCommand[]> {
	const collector = new CommandRegistrationCollector();
	const commandPieces = collectPieces().filter((piece) => piece.key.startsWith('commands:'));
	const loaded = await Promise.all(
		commandPieces.map(async (piece) => ({
			piece,
			mod: (await import(pathToFileURL(path.join(SRC_ROOT, piece.file)).href)) as Record<string, unknown>
		}))
	);
	for (const { piece, mod } of loaded) {
		for (const exported of Object.values(mod)) {
			if (typeof exported !== 'function' || !(exported.prototype instanceof Command)) continue;
			const instance = new (exported as new (ctx: unknown, opts: unknown) => Command)(
				{ store: { name: 'commands' }, root: SRC_ROOT, path: path.join(SRC_ROOT, piece.file), name: piece.key.slice('commands:'.length) },
				{}
			);
			await instance.registerApplicationCommands?.(collector as never);
		}
	}
	return collector.entries;
}

describe('등록 명령 목록 고정 (32 전역 슬래시 + 3 오른쪽 클릭 메뉴 + 1 개발 명령)', () => {
	const prevClient = container.client;
	let entries: CollectedCommand[] = [];

	beforeAll(async () => {
		setConfigForTesting(makeTestConfig({ DEV_GUILD_IDS: DEV_GUILD_ID }));
		container.client = { options: {} } as never;
		entries = await collectAllRealCommands();
	}, 30_000);

	afterAll(() => {
		container.client = prevClient;
		setConfigForTesting(null);
	});

	it('전역 슬래시 32개, 컨텍스트 메뉴 3개, 개발 전용 1개가 정확히 수집돼요', () => {
		const globalSlash = entries
			.filter((entry) => !entry.isGuildScoped && entry.kind === 'chatInput')
			.map((entry) => {
				const raw = entry.raw as RESTPostAPIChatInputApplicationCommandsJSONBody;
				return {
					name: raw.name,
					ko: raw.name_localizations?.ko,
					options: (raw.options ?? []).map((opt) => ({
						name: opt.name,
						ko: opt.name_localizations?.ko,
						type: opt.type,
						required: Boolean('required' in opt && opt.required)
					}))
				};
			})
			.sort((a, b) => a.name.localeCompare(b.name));

		expect(globalSlash).toEqual([
			{ name: 'announce', ko: '공지', options: [] },
			{ name: 'chart', ko: '차트', options: [] },
			{ name: 'checkin', ko: '출석', options: [] },
			{ name: 'debug', ko: '디버그', options: [] },
			{
				name: 'delivery',
				ko: '택배',
				options: [
					{ name: 'carrier', ko: '택배사', type: ApplicationCommandOptionType.String, required: true },
					{ name: 'tracking_number', ko: '운송장번호', type: ApplicationCommandOptionType.String, required: true }
				]
			},
			{ name: 'emojimaker', ko: '이모지만들기', options: [] },
			{ name: 'filter', ko: '필터', options: [] },
			{ name: 'game', ko: '게임', options: [] },
			{ name: 'giveaway', ko: '나눔', options: [] },
			{ name: 'help', ko: '도움말', options: [] },
			{ name: 'horoscope', ko: '운세', options: [] },
			{
				name: 'lyrics',
				ko: '가사',
				options: [{ name: 'query', ko: '검색어', type: ApplicationCommandOptionType.String, required: false }]
			},
			{ name: 'music', ko: '음악', options: [] },
			{ name: 'nowplaying', ko: '현재곡', options: [] },
			{ name: 'pause', ko: '일시정지', options: [] },
			{ name: 'ping', ko: '핑', options: [] },
			{
				name: 'play',
				ko: '재생',
				options: [
					{ name: 'query', ko: '검색어', type: ApplicationCommandOptionType.String, required: true },
					{ name: 'position', ko: '위치', type: ApplicationCommandOptionType.String, required: false }
				]
			},
			{ name: 'playlist', ko: '플레이리스트', options: [] },
			{ name: 'previous', ko: '이전곡', options: [] },
			{ name: 'privacy', ko: '개인정보', options: [] },
			{
				name: 'profile',
				ko: '프로필',
				options: [{ name: 'user', ko: '유저', type: ApplicationCommandOptionType.User, required: false }]
			},
			{
				name: 'purge',
				ko: '청소',
				options: [
					{ name: 'amount', ko: '수량', type: ApplicationCommandOptionType.Integer, required: true },
					{ name: 'user', ko: '대상', type: ApplicationCommandOptionType.User, required: false },
					{ name: 'keyword', ko: '키워드', type: ApplicationCommandOptionType.String, required: false },
					{ name: 'kind', ko: '종류', type: ApplicationCommandOptionType.String, required: false },
					{ name: 'days', ko: '기간', type: ApplicationCommandOptionType.Integer, required: false }
				]
			},
			{ name: 'queue', ko: '대기열', options: [] },
			{
				name: 'repeat',
				ko: '반복',
				options: [{ name: 'mode', ko: '모드', type: ApplicationCommandOptionType.String, required: false }]
			},
			{
				name: 'say',
				ko: '말하기',
				options: [
					{ name: 'text', ko: '내용', type: ApplicationCommandOptionType.String, required: true },
					{ name: 'voice', ko: '음성', type: ApplicationCommandOptionType.String, required: false }
				]
			},
			{
				name: 'seek',
				ko: '시간이동',
				options: [{ name: 'time', ko: '시간', type: ApplicationCommandOptionType.String, required: true }]
			},
			{ name: 'settings', ko: '설정', options: [] },
			{ name: 'skip', ko: '건너뛰기', options: [] },
			{ name: 'stop', ko: '정지', options: [] },
			{ name: 'tts', ko: 'tts', options: [] },
			{
				name: 'volume',
				ko: '볼륨',
				options: [{ name: 'level', ko: '크기', type: ApplicationCommandOptionType.Integer, required: false }]
			},
			{
				name: 'weather',
				ko: '날씨',
				options: [{ name: 'location', ko: '위치', type: ApplicationCommandOptionType.String, required: true }]
			}
		]);

		const contextMenus = entries
			.filter((entry) => !entry.isGuildScoped && entry.kind === 'contextMenu')
			.map((entry) => {
				const raw = entry.raw as RESTPostAPIContextMenuApplicationCommandsJSONBody;
				return { name: raw.name, ko: raw.name_localizations?.ko, type: raw.type };
			})
			.sort((a, b) => a.name.localeCompare(b.name));

		expect(contextMenus).toEqual([
			{ name: 'Play This', ko: '이 노래 재생', type: ApplicationCommandType.Message },
			{ name: 'Read Aloud', ko: '소리 내어 읽기', type: ApplicationCommandType.Message },
			{ name: 'View Profile', ko: '프로필 보기', type: ApplicationCommandType.User }
		]);

		const devCommands = entries
			.filter((entry) => entry.isGuildScoped)
			.map((entry) => {
				const raw = entry.raw as RESTPostAPIChatInputApplicationCommandsJSONBody;
				return { name: raw.name, ko: raw.name_localizations?.ko, guildIds: entry.guildIds };
			});

		expect(devCommands).toEqual([{ name: 'dev', ko: '개발', guildIds: [DEV_GUILD_ID] }]);
	});

	it('등록하는 이름과 이름표가 서로 같아요', () => {
		const registered = (kind: CollectedCommand['kind']) =>
			Object.fromEntries(entries.filter((entry) => entry.kind === kind).map((entry) => [entry.name, entry.raw.name_localizations?.ko]));
		expect(registered('chatInput')).toEqual(COMMAND_NAMES);
		expect(registered('contextMenu')).toEqual(CONTEXT_MENU_NAMES);
	});

	it('관리 명령 네 개만 기본 권한으로 숨겨요', () => {
		const hidden = entries.flatMap(({ name, raw }) => (raw.default_member_permissions ? [[name, raw.default_member_permissions]] : []));
		expect(Object.fromEntries(hidden)).toEqual({
			announce: String(PermissionFlagsBits.ManageGuild),
			giveaway: String(PermissionFlagsBits.ManageGuild),
			settings: String(PermissionFlagsBits.ManageGuild),
			purge: String(PermissionFlagsBits.ManageMessages)
		});
	});

	it('/청소 종류는 세 가지 중 하나만 골라요', () => {
		const purge = entries.find(({ name }) => name === 'purge')!.raw as RESTPostAPIChatInputApplicationCommandsJSONBody;
		const kind = purge.options!.find(({ name }) => name === 'kind') as { choices: { name_localizations: { ko: string }; value: string }[] };
		expect(kind.choices.map(({ name_localizations: { ko }, value }) => [ko, value])).toEqual([
			['시루가 보낸 메시지', 'bot'],
			['첨부파일 있는 메시지', 'attachment'],
			['링크 있는 메시지', 'link']
		]);
	});

	it('하위 명령과 불리언 옵션이 없고, 설명 길이가 디스코드 제한(100자) 안이에요', () => {
		for (const entry of entries) {
			if (entry.kind !== 'chatInput') continue;
			const raw = entry.raw as RESTPostAPIChatInputApplicationCommandsJSONBody;
			expect(raw.description.length).toBeLessThanOrEqual(100);
			expect((raw.description_localizations?.ko ?? '').length).toBeLessThanOrEqual(100);
			for (const opt of raw.options ?? []) {
				expect(opt.type).not.toBe(ApplicationCommandOptionType.Subcommand);
				expect(opt.type).not.toBe(ApplicationCommandOptionType.SubcommandGroup);
				expect(opt.type).not.toBe(ApplicationCommandOptionType.Boolean);
				expect(opt.description.length).toBeLessThanOrEqual(100);
				expect((opt.description_localizations?.ko ?? '').length).toBeLessThanOrEqual(100);
			}
		}
	});
});
