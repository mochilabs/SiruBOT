import { ChannelType, type Guild, type GuildBasedChannel, type Role } from 'discord.js';
import type { MusicToolPort } from '../../../music/index.ts';
import type { AiToolContext } from './types.ts';

export function requireGuild(ctx: AiToolContext): string {
	if (!ctx.guildId) throw new Error('서버 채널에서만 봇 설정을 사용할 수 있어요.');
	return ctx.guildId;
}

export function requireManageGuildPermission(ctx: AiToolContext, port: Pick<MusicToolPort, 'checkManageGuild'>): void {
	requireGuild(ctx);
	if (!ctx.member) throw new Error('사용자 권한을 확인할 수 없어요.');
	let allowed = false;
	try {
		allowed = port.checkManageGuild(ctx.member);
	} catch {
		allowed = false;
	}
	if (!allowed) {
		throw new Error('봇 설정은 서버 관리(Manage Guild) 권한이 있는 멤버만 변경할 수 있어요.');
	}
}

export function isNoneValue(val: unknown): boolean {
	if (val === null || val === undefined) return true;
	const s = String(val).trim().toLowerCase();
	return s === '' || s === 'none' || s === 'null' || s === '해제' || s === '삭제' || s === '없음';
}

export function isSet(raw: unknown): boolean {
	return raw !== undefined && raw !== null;
}

export function boundedInt(raw: unknown, min: number, max: number, label: string): number {
	const value = Math.round(Number(raw));
	if (!Number.isFinite(value)) throw new Error(`${label}은 숫자여야 해요.`);
	return Math.max(min, Math.min(max, value));
}

function pickUnique<T extends { name: string }>(matches: T[], input: string, kind: string): T {
	const [only, ...rest] = matches;
	if (only && rest.length === 0) return only;
	if (only) {
		const names = matches
			.slice(0, 5)
			.map((m) => `'${m.name}'`)
			.join(', ');
		throw new Error(`'${input}'와 비슷한 ${kind}이 여러 개예요 (${names}). 정확한 이름이나 멘션으로 알려 주세요.`);
	}
	throw new Error(`'${input}' ${kind}을 찾을 수 없어요. ${kind} 이름이나 멘션을 확인해 주세요.`);
}

function resolveChannel(guild: Guild, input: string): GuildBasedChannel {
	const trimmed = String(input).trim();
	const mentionMatch = /^<#([^>]+)>$/.exec(trimmed);
	const rawId = mentionMatch ? mentionMatch[1]! : trimmed;

	const byId = guild.channels.cache.get(rawId);
	if (byId) return byId;

	const cleanName = trimmed.replace(/^#/, '').toLowerCase();
	const byName = guild.channels.cache.find((c) => c.name.toLowerCase() === cleanName);
	if (byName) return byName;

	const partial = guild.channels.cache.filter((c) => c.name.toLowerCase().includes(cleanName)).map((c) => c);
	return pickUnique(partial, input, '채널');
}

export function resolveTextChannel(guild: Guild, input: string): GuildBasedChannel {
	const ch = resolveChannel(guild, input);
	if (!ch.isTextBased()) throw new Error(`'#${ch.name}' 채널은 텍스트 채널이 아니에요.`);
	return ch;
}

export function resolveVoiceChannel(guild: Guild, input: string): GuildBasedChannel {
	const ch = resolveChannel(guild, input);
	if (!ch.isVoiceBased()) throw new Error(`'#${ch.name}' 채널은 음성 채널이 아니에요.`);
	return ch;
}

export function resolveCategoryChannel(guild: Guild, input: string): GuildBasedChannel {
	const ch = resolveChannel(guild, input);
	if (ch.type !== ChannelType.GuildCategory) throw new Error(`'${ch.name}' 채널은 카테고리가 아니에요. 카테고리를 지정해 주세요.`);
	return ch;
}

export function resolveRole(guild: Guild, input: string): Role {
	const trimmed = String(input).trim();
	const mentionMatch = /^<@&([^>]+)>$/.exec(trimmed);
	const rawId = mentionMatch ? mentionMatch[1]! : trimmed;

	const byId = guild.roles.cache.get(rawId);
	if (byId) return byId;

	const cleanName = trimmed.replace(/^@/, '').toLowerCase();
	const byName = guild.roles.cache.find((r) => r.name.toLowerCase() === cleanName);
	if (byName) return byName;

	const partial = guild.roles.cache.filter((r) => r.name.toLowerCase().includes(cleanName)).map((r) => r);
	return pickUnique(partial, input, '역할');
}

export function channelToggle(raw: unknown, guild: Guild): { channel: GuildBasedChannel; enabled: boolean; allText: string[] } | null {
	if (!raw || typeof raw !== 'object') return null;
	const toggle = raw as { channel?: unknown; enabled?: unknown };
	if (!toggle.channel) return null;
	return {
		channel: resolveTextChannel(guild, String(toggle.channel)),
		enabled: Boolean(toggle.enabled),
		allText: guild.channels.cache.filter((c) => c.isTextBased()).map((c) => c.id)
	};
}
