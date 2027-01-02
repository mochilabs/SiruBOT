import type { Message } from 'discord.js';

export interface TtsTextResolvers {
	memberName(id: string): string | null;
	roleName(id: string): string | null;
	channelName(id: string): string | null;
}

export function preprocessTtsText(raw: string, resolvers: TtsTextResolvers): string {
	let text = raw ?? '';
	text = text.replace(/\|\|([\s\S]*?)\|\|/g, '$1');
	text = text.replace(/```(?:\w*\n)?([\s\S]*?)```/g, '$1');
	text = text.replace(/`([^`\n]+)`/g, '$1');
	text = text.replace(/(^|\n)>{1,3}[ \t]*/g, '$1');
	text = text.replace(/<@!?(\d+)>/g, (_match, id: string) => resolvers.memberName(id) ?? '사용자');
	text = text.replace(/<@&(\d+)>/g, (_match, id: string) => resolvers.roleName(id) ?? '역할');
	text = text.replace(/<#(\d+)>/g, (_match, id: string) => resolvers.channelName(id) ?? '채널');
	text = text.replace(/<a?:([\w~]+):\d+>/g, '$1');
	text = text.replace(/@(everyone|here)\b/g, '모두');
	text = text.replace(/\b(?:https?:\/\/|www\.)[^\s<]+/gi, '링크');
	return text.replace(/\s+/g, ' ').trim();
}

/** 메시지에서 멘션 캐시로 리졸버를 만든 뒤 전처리한다 — 실 lookup은 캐시만 쓰고 fetch하지 않는다. */
export function preprocessTtsMessage(message: Message): string {
	return preprocessTtsText(message.content ?? '', {
		memberName: (id) => {
			const member = message.mentions.members?.get(id);
			if (member) return member.displayName ?? member.user.username;
			return message.mentions.users?.get(id)?.username ?? null;
		},
		roleName: (id) => message.mentions.roles.get(id)?.name ?? null,
		channelName: (id) => {
			const channel = message.mentions.channels.get(id);
			return channel && 'name' in channel ? channel.name : null;
		}
	});
}
