// Server security settings shared by the bot and the dashboard. Client-safe: no node imports.
import { z } from 'zod';
import { redisIdSchema } from './redisChannels.js';
import { nullableSnowflakeSchema, snowflakeSchema } from './snowflake.js';

export const SPAM_LEVELS = ['off', 'low', 'normal', 'high'] as const;
export type SpamLevel = (typeof SPAM_LEVELS)[number];
export const SPAM_WINDOW_MS = 5_000;
export const SPAM_LIMITS: Record<Exclude<SpamLevel, 'off'>, number> = { low: 12, normal: 8, high: 5 };

export const SPAM_ACTIONS = ['delete', 'timeout', 'kick'] as const;
export type SpamAction = (typeof SPAM_ACTIONS)[number];
export const TRAP_ACTIONS = ['timeout', 'kick', 'ban'] as const;
export type TrapAction = (typeof TRAP_ACTIONS)[number];
export type SecurityAction = SpamAction | TrapAction;

export const SECURITY_TIMEOUT_MINUTES = 10;
export const TRAP_SWEEP_MS = 60 * 60 * 1000;
export const SECURITY_EVIDENCE_DAYS = 7;

export const SPAM_LEVEL_OPTIONS: readonly { value: SpamLevel; label: string; description: string }[] = [
	{ value: 'off', label: '끄기', description: '도배를 막지 않아요' },
	{ value: 'low', label: '느슨하게', description: `5초에 메시지 ${SPAM_LIMITS.low}개부터` },
	{ value: 'normal', label: '보통', description: `5초에 메시지 ${SPAM_LIMITS.normal}개부터` },
	{ value: 'high', label: '엄격하게', description: `5초에 메시지 ${SPAM_LIMITS.high}개부터` }
];
export const SPAM_ACTION_OPTIONS: readonly { value: SpamAction; label: string; description: string }[] = [
	{ value: 'delete', label: '글만 지우기', description: '알림 채널에 기록을 남겨요' },
	{ value: 'timeout', label: '10분 타임아웃', description: '글을 지우고 10분 동안 쉬게 해요' },
	{ value: 'kick', label: '추방', description: '글을 지우고 서버에서 내보내요' }
];
export const TRAP_ACTION_OPTIONS: readonly { value: TrapAction; label: string; description: string }[] = [
	{ value: 'timeout', label: '10분 타임아웃', description: '운영진이 확인할 때까지 잠깐 쉬게 해요' },
	{ value: 'kick', label: '추방', description: '계정을 되찾은 멤버는 초대 링크로 다시 올 수 있어요' },
	{ value: 'ban', label: '차단', description: '운영진이 풀어 줘야 다시 올 수 있어요' }
];

export const SECURITY_MESSAGE_KEYS = ['spamAlert', 'spamDm', 'trapWarning', 'trapAlert', 'trapDm'] as const;
export type SecurityMessageKey = (typeof SECURITY_MESSAGE_KEYS)[number];
export const SECURITY_MESSAGE_MAX_LENGTH = 1500;

export const SECURITY_VARIABLES = {
	'{유저}': '걸린 멤버 멘션',
	'{유저이름}': '걸린 멤버 이름',
	'{서버}': '서버 이름',
	'{채널}': '글을 쓴 채널',
	'{개수}': '글 개수',
	'{조치}': '봇이 한 일'
} as const;
export type SecurityVariable = keyof typeof SECURITY_VARIABLES;
export type SecurityVariables = Partial<Record<SecurityVariable, string>>;

export interface SecurityMessage {
	text: string;
	accentColor: string | null;
}

export interface SecurityMessageDef {
	label: string;
	description: string;
	variables: readonly SecurityVariable[];
	text: string;
	/** What the dashboard preview fills in. */
	sample: SecurityVariables;
}

const SAMPLE_USER = { '{유저}': '@도토리', '{유저이름}': '도토리', '{서버}': '새벽 게임 길드' } as const;

export const SECURITY_MESSAGES: Record<SecurityMessageKey, SecurityMessageDef> = {
	spamAlert: {
		label: '도배 알림',
		description: '알림 채널에 올라와요',
		variables: ['{유저}', '{유저이름}', '{서버}', '{채널}', '{개수}', '{조치}'],
		text: '### 도배를 막았어요\n{유저} 님이 {채널}에 5초 동안 메시지 **{개수}개**를 보냈어요.\n{조치}',
		sample: { ...SAMPLE_USER, '{채널}': '#자유채팅', '{개수}': '8', '{조치}': '글을 지우고 10분 타임아웃을 줬어요.' }
	},
	spamDm: {
		label: '도배 안내 DM',
		description: '타임아웃이나 추방을 받은 멤버에게 보내요',
		variables: ['{유저이름}', '{서버}', '{조치}'],
		text: '### {서버}에서 도배를 막았어요\n짧은 시간에 글을 너무 많이 올렸어요. {조치}\n-# 직접 올린 글이 아니라면 디스코드 비밀번호를 바꿔 주세요',
		sample: { ...SAMPLE_USER, '{조치}': '10분 동안 글을 쓸 수 없어요.' }
	},
	trapWarning: {
		label: '함정 채널 경고',
		description: '함정 채널에 올려 두는 글이에요',
		variables: ['{서버}', '{조치}'],
		text: '## 이 채널에 글을 쓰지 마세요\n스팸 계정을 잡으려고 둔 함정이에요. 글을 쓰면 **{조치}**.\n-# 이 채널은 숨기거나 알림을 꺼도 돼요',
		sample: { ...SAMPLE_USER, '{조치}': '바로 서버에서 추방돼요' }
	},
	trapAlert: {
		label: '허니팟 알림',
		description: '알림 채널에 올라와요',
		variables: ['{유저}', '{유저이름}', '{서버}', '{채널}', '{개수}', '{조치}'],
		text: '### 함정에 걸린 계정을 막았어요\n{유저} 님이 {채널}에 글을 썼어요. {조치}\n최근 1시간 동안 쓴 글 **{개수}개**를 지웠어요.',
		sample: { ...SAMPLE_USER, '{채널}': '#글-쓰지-마세요', '{개수}': '14', '{조치}': '서버에서 추방했어요.' }
	},
	trapDm: {
		label: '허니팟 안내 DM',
		description: '함정에 걸린 멤버에게 보내요',
		variables: ['{유저이름}', '{서버}', '{조치}'],
		text: '### {서버}의 함정 채널에 글이 올라왔어요\n글을 쓰면 안 되는 채널이에요. {조치}\n**직접 쓰지 않았다면 계정이 해킹된 것일 수 있어요.** 비밀번호를 바꾸고 2단계 인증을 켜 주세요.',
		sample: { ...SAMPLE_USER, '{조치}': '서버에서 추방됐어요. 초대 링크로 다시 들어올 수 있어요.' }
	}
};

export const securityMessageSchema = z.object({
	text: z
		.string()
		.trim()
		.min(1, '메시지를 입력해 주세요.')
		.max(SECURITY_MESSAGE_MAX_LENGTH, `메시지는 ${SECURITY_MESSAGE_MAX_LENGTH}자까지 쓸 수 있어요.`),
	accentColor: z
		.string()
		.regex(/^#[0-9a-fA-F]{6}$/, '색은 #FF85C0처럼 적어 주세요.')
		.nullable()
});

export type SecurityMessages = Partial<Record<SecurityMessageKey, SecurityMessage>>;

export interface SecuritySettings {
	alertChannelId: string | null;
	spamLevel: SpamLevel;
	spamAction: SpamAction;
	inviteFilter: boolean;
	trapChannelId: string | null;
	trapMessageId: string | null;
	trapAction: TrapAction;
	messages: SecurityMessages;
}

export const SECURITY_DEFAULTS: SecuritySettings = {
	alertChannelId: null,
	spamLevel: 'off',
	spamAction: 'timeout',
	inviteFilter: false,
	trapChannelId: null,
	trapMessageId: null,
	trapAction: 'kick',
	messages: {}
};

/** The trap channel is missing on purpose: only the bot changes it, because it has to post the warning. A null message goes back to the default. */
export const securityPatchSchema = z
	.object({
		alertChannelId: nullableSnowflakeSchema,
		spamLevel: z.enum(SPAM_LEVELS),
		spamAction: z.enum(SPAM_ACTIONS),
		inviteFilter: z.boolean(),
		trapAction: z.enum(TRAP_ACTIONS),
		messages: z.partialRecord(z.enum(SECURITY_MESSAGE_KEYS), securityMessageSchema.nullable())
	})
	.partial();
export type SecurityPatch = z.infer<typeof securityPatchSchema>;

const oneOf = <const V extends readonly string[]>(values: V, value: unknown, fallback: V[number]): V[number] =>
	(values as readonly unknown[]).includes(value) ? (value as V[number]) : fallback;

function readMessages(raw: unknown): SecurityMessages {
	const source = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
	const messages: SecurityMessages = {};
	for (const key of SECURITY_MESSAGE_KEYS) {
		const parsed = securityMessageSchema.safeParse(source[key]);
		if (parsed.success) messages[key] = parsed.data;
	}
	return messages;
}

export function readSecuritySettings(row: { [K in keyof SecuritySettings]: unknown } | null): SecuritySettings {
	if (!row) return SECURITY_DEFAULTS;
	const id = (value: unknown) => (typeof value === 'string' && value ? value : null);
	return {
		alertChannelId: id(row.alertChannelId),
		spamLevel: oneOf(SPAM_LEVELS, row.spamLevel, SECURITY_DEFAULTS.spamLevel),
		spamAction: oneOf(SPAM_ACTIONS, row.spamAction, SECURITY_DEFAULTS.spamAction),
		inviteFilter: row.inviteFilter === true,
		trapChannelId: id(row.trapChannelId),
		trapMessageId: id(row.trapMessageId),
		trapAction: oneOf(TRAP_ACTIONS, row.trapAction, SECURITY_DEFAULTS.trapAction),
		messages: readMessages(row.messages)
	};
}

export function mergeSecurityMessages(current: SecurityMessages, patch: SecurityPatch['messages']): SecurityMessages {
	const next: SecurityMessages = { ...current };
	for (const key of SECURITY_MESSAGE_KEYS) {
		const message = patch?.[key];
		if (message === undefined) continue;
		if (message === null || (message.text === SECURITY_MESSAGES[key].text && message.accentColor === null)) delete next[key];
		else next[key] = message;
	}
	return next;
}

const VARIABLE_PATTERN = new RegExp(Object.keys(SECURITY_VARIABLES).join('|'), 'g');
const RENDERED_MAX_LENGTH = 3_500;

/** One pass, so a member called "{서버}" stays as typed. */
export function renderSecurityText(text: string, variables: SecurityVariables): string {
	return text.replace(VARIABLE_PATTERN, (token) => variables[token as SecurityVariable] ?? token).slice(0, RENDERED_MAX_LENGTH);
}

const INVITE_PATTERN = /(?:discord\s*\.\s*gg|discord(?:app)?\s*\.\s*com\s*\/\s*invite)\s*\/\s*([a-z0-9-]{2,32})/gi;

export function inviteCodes(content: string): string[] {
	return [...new Set([...content.matchAll(INVITE_PATTERN)].map((match) => match[1]!))];
}

export const SECURITY_TRAP_OPS = ['status', 'sync', 'create', 'use', 'repost', 'off'] as const;
export const securityTrapActionSchema = z.discriminatedUnion('op', [
	z.object({ op: z.enum(['create', 'repost', 'off']) }),
	z.object({ op: z.literal('use'), channelId: snowflakeSchema })
]);

export const securityTrapRequestSchema = z.object({
	requestId: z.string().uuid(),
	guildId: redisIdSchema,
	op: z.enum(SECURITY_TRAP_OPS),
	channelId: redisIdSchema.optional()
});
export type SecurityTrapRequest = z.infer<typeof securityTrapRequestSchema>;

export const securityStatusSchema = z.object({
	/** Korean names of the permissions the bot lacks for what is turned on. */
	missingPermissions: z.array(z.string()),
	permissionUrl: z.string().nullable()
});
export type SecurityStatus = z.infer<typeof securityStatusSchema>;

export const securityTrapResponseSchema = z.object({
	requestId: z.string().uuid(),
	guildId: redisIdSchema,
	error: z.string().optional(),
	status: securityStatusSchema.optional()
});
