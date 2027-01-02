import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { themeEmojiName } from './guildSettingsContract.js';
import { currentThemePreset } from './themeContext.js';

type EmojiIdMap = Record<string, string>;

const APP_EMOJI_FALLBACKS = {
	arrow_back: '⏮️',
	arrow_down: '⬇️',
	arrow_forward: '⏭️',
	arrow_up: '⬆️',
	artist: '💿',
	autoplay: '✨',
	autoplay_off: '💤',
	bag: '👜',
	bell: '🔔',
	boom: '💥',
	box: '📦',
	pause: '⏸️',
	broken_heart: '💔',
	bulb: '💡',
	cake: '🍰',
	calendar: '📅',
	cat: '🐱',
	cd: '💿',
	dashboard: '🖥️',
	chapter: '🎬',
	chart: '📊',
	clipboard: '📋',
	clock: '🕐',
	cloudy: '☁️',
	clover: '🍀',
	coin: '🪙',
	crown: '👑',
	crystal_ball: '🔮',
	dice: '🎲',
	dice_edit: '✏️',
	disk: '💾',
	drop: '💧',
	end_flag: '🔚',
	error: '❌',
	eye: '👁️',
	film: '🎬',
	fire: '🔥',
	fist: '✊',
	fist_bump: '👊',
	flash: '⚡',
	folder: '📁',
	frame: '🖼️',
	gamepad: '🎮',
	gem: '💎',
	globe: '🌐',
	headphone: '🎧',
	heart: '❤️',
	help: '❓',
	hourglass: '⏳',
	house: '🏠',
	id: '🆔',
	inbox_tray: '📥',
	info: 'ℹ️',
	key: '🔑',
	link: '🔗',
	loading: '⏳',
	lock: '🔒',
	mag: '🔍',
	megaphone: '📢',
	mic: '🎤',
	money: '💰',
	mask: '🎭',
	music_note: '🎵',
	music_notes: '🎶',
	music_off: '🚫',
	/** 투명해서 자리만 차지해요. 아이콘이 없는 줄을 아이콘이 있는 줄과 맞출 때 써요. */
	pad: '\u3000',
	page_next: '➡️',
	page_prev: '⬅️',
	palette: '🎨',
	party: '🎉',
	people: '👥',
	pin: '📌',
	plane: '✈️',
	play: '▶️',
	plus: '➕',
	radio_wave: '📡',
	rain: '🌧️',
	queue: '📜',
	repeat: '🔁',
	repeat_one: '🔂',
	repeat_off: '➡️',
	robot: '🤖',
	scissors: '✂️',
	scroll: '📄',
	shield: '🛡️',
	shuffle: '🔀',
	stop: '⏹️',
	sleep: '😴',
	melt: '🫠',
	sad: '😭',
	smile: '😀',
	source: '📚',
	sparkle: '✨',
	/** 머리 양쪽으로 퍼지는 물결이에요. 숫자는 켜진 물결 수예요. */
	spatial_l0: '⚪',
	spatial_l1: '🔈',
	spatial_l2: '🔉',
	spatial_l3: '🔊',
	spatial_r0: '⚪',
	spatial_r1: '🔈',
	spatial_r2: '🔉',
	spatial_r3: '🔊',
	spectrum: '📊',
	speech: '💬',
	sprout: '🌱',
	star: '⭐',
	status_error: '🔴',
	status_off: '⚪',
	status_on: '🟢',
	status_wait: '🟡',
	success: '✅',
	sun_cloud: '⛅',
	target: '🎯',
	thermo: '🌡️',
	ticket: '🎫',
	tools: '🛠️',
	trash: '🗑️',
	trophy: '🏆',
	up_next: '⏭️',
	user: '👤',
	volume_muted: '🔇',
	volume_down: '🔉',
	volume_up: '🔊',
	warning: '⚠️',
	wave: '👋',
	windy: '🌬️'
} as const;

/** 그림 파일이 GIF인 이모지예요. 디스코드는 움직이는 이모지를 다른 문법으로 적어요. */
const ANIMATED_EMOJIS: ReadonlySet<string> = new Set<keyof typeof APP_EMOJI_FALLBACKS>(['loading']);

export type AppEmojiFallbackKey = keyof typeof APP_EMOJI_FALLBACKS;
export const APP_EMOJI_NAMES = Object.keys(APP_EMOJI_FALLBACKS) as AppEmojiFallbackKey[];

export function emoji(name: AppEmojiFallbackKey): string;
export function emoji(name: string, fallback: string): string;
export function emoji(name: string, fallback?: string): string {
	const fallbackText = fallback ?? (name in APP_EMOJI_FALLBACKS ? APP_EMOJI_FALLBACKS[name as AppEmojiFallbackKey] : '❓');
	const themed = themeEmojiName(name, currentThemePreset());
	const resolvedName = cachedMap?.[themed] ? themed : name;
	const id = cachedMap?.[resolvedName];
	if (!id) return fallbackText;
	if (!/^[a-z0-9_]{2,32}$/.test(resolvedName)) return fallbackText;
	return `<${ANIMATED_EMOJIS.has(name) ? 'a' : ''}:${resolvedName}:${id}>`;
}

let cachedMap: EmojiIdMap | null = null;
let loadPromise: Promise<EmojiIdMap> | null = null;
let retryScheduled = false;
let retryAttempts = 0;
const MAX_LOAD_RETRIES = 5;

function candidatePaths(): string[] {
	return [
		join(process.cwd(), 'resources', 'emoji_replacement', 'emoji-ids.json'),
		join(process.cwd(), '..', '..', 'resources', 'emoji_replacement', 'emoji-ids.json'),
		join(process.cwd(), 'resources', 'emoji-ids.json'),
		join(process.cwd(), 'apps', 'bot', 'resources', 'emoji-ids.json'),
		join('/app', 'resources', 'emoji_replacement', 'emoji-ids.json')
	];
}

async function loadEmojiIdMap(): Promise<EmojiIdMap> {
	for (const path of candidatePaths()) {
		try {
			const raw = await readFile(/* turbopackIgnore: true */ path, 'utf-8');
			const parsed = JSON.parse(raw) as EmojiIdMap;
			if (parsed && typeof parsed === 'object') return parsed;
		} catch {}
	}
	return {};
}

export function setAppEmojiIdMap(map: EmojiIdMap): void {
	if (map && Object.keys(map).length) cachedMap = { ...cachedMap, ...map };
}

export async function ensureAppEmojisLoaded(): Promise<void> {
	if (cachedMap) return;
	loadPromise ??= loadEmojiIdMap();

	const map = await loadPromise;
	if (Object.keys(map).length) {
		cachedMap = map;
		retryAttempts = 0;
		return;
	}
	loadPromise = null;
	if (!retryScheduled && retryAttempts < MAX_LOAD_RETRIES) {
		retryScheduled = true;
		retryAttempts += 1;
		setTimeout(() => {
			retryScheduled = false;
			void ensureAppEmojisLoaded();
		}, 30_000).unref?.();
	}
}
