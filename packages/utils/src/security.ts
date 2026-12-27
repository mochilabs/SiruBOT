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

export const VERIFY_METHODS = ['turnstile', 'image'] as const;
export type VerifyMethod = (typeof VERIFY_METHODS)[number];
export const VERIFY_METHOD_OPTIONS: readonly { value: VerifyMethod; label: string; description: string }[] = [
	{ value: 'turnstile', label: 'Turnstile', description: '대시보드 링크를 열어 확인해요. 스팸 계정을 더 잘 막아요' },
	{ value: 'image', label: '이미지 캡챠', description: '디스코드에서 그림 속 글자를 적어요. 간단한 봇만 막고, AI는 풀 수 있어요' }
];
export const VERIFY_MIN_DAYS = [0, 7, 30] as const;
export type VerifyMinDays = (typeof VERIFY_MIN_DAYS)[number];
export const VERIFY_MIN_DAYS_OPTIONS: readonly { value: VerifyMinDays; label: string; description: string }[] = [
	{ value: 0, label: '제한 없음', description: '누구나 바로 인증해요' },
	{ value: 7, label: '7일 넘은 계정', description: '만든 지 7일이 안 된 계정은 운영진이 확인해요' },
	{ value: 30, label: '30일 넘은 계정', description: '만든 지 30일이 안 된 계정은 운영진이 확인해요' }
];
export const VERIFY_LINK_MINUTES = 10;

export const SPAM_MESSAGE_KEYS = ['spamAlert', 'spamDm'] as const;
export const TRAP_MESSAGE_KEYS = ['trapWarning', 'trapAlert', 'trapDm'] as const;
export const VERIFY_MESSAGE_KEYS = [
	'gate',
	'verifyLink',
	'verifyImage',
	'verified',
	'verifyWrong',
	'verifyRest',
	'verifyExpired',
	'verifyDown',
	'verifyAlready',
	'verifyWait',
	'reviewSent',
	'reviewAlert',
	'reviewDm'
] as const;
export const SECURITY_MESSAGE_KEYS = [...VERIFY_MESSAGE_KEYS, ...SPAM_MESSAGE_KEYS, ...TRAP_MESSAGE_KEYS] as const;
export type SecurityMessageKey = (typeof SECURITY_MESSAGE_KEYS)[number];
export const SECURITY_MESSAGE_MAX_LENGTH = 1500;

export const SECURITY_VARIABLES = {
	'{유저}': '걸린 멤버 멘션',
	'{유저이름}': '걸린 멤버 이름',
	'{서버}': '서버 이름',
	'{채널}': '글을 쓴 채널',
	'{개수}': '글 개수',
	'{조치}': '봇이 한 일',
	'{역할}': '인증하면 받는 역할',
	'{일수}': '계정을 만들고 지난 날 수나 서버 기준',
	'{횟수}': '남은 기회'
} as const;
export type SecurityVariable = keyof typeof SECURITY_VARIABLES;
export type SecurityVariables = Partial<Record<SecurityVariable, string>>;

export interface SecurityMessage {
	text: string;
	accentColor: string | null;
	/** Null or missing keeps the default label. */
	buttonLabel?: string | null;
}

export interface SecurityMessageDef {
	label: string;
	description: string;
	variables: readonly SecurityVariable[];
	text: string;
	/** The main button under the message, when it has one. */
	button?: string;
	/** What the dashboard preview fills in. */
	sample: SecurityVariables;
}

const SAMPLE_USER = { '{유저}': '@도토리', '{유저이름}': '도토리', '{서버}': '새벽 게임 길드' } as const;

export const SECURITY_MESSAGES: Record<SecurityMessageKey, SecurityMessageDef> = {
	gate: {
		label: '인증 안내',
		description: '인증 채널에 올려 두는 글이에요',
		variables: ['{서버}', '{역할}'],
		text: '## 어서 오세요!\n아래 버튼을 누르고 확인을 마치면 채널이 열려요.',
		button: '인증하기',
		sample: { ...SAMPLE_USER, '{역할}': '@멤버' }
	},
	verifyLink: {
		label: 'Turnstile 링크',
		description: '인증하기를 누르면 보여요',
		variables: ['{유저이름}', '{서버}'],
		text: '### 마지막 확인만 남았어요\n아래 버튼을 누르면 시루봇 대시보드가 열려요. 로그인하지 않아도 돼요.',
		button: '대시보드에서 확인하기',
		sample: { ...SAMPLE_USER }
	},
	verifyImage: {
		label: '이미지 캡챠',
		description: '이미지 캡챠를 고른 서버에서 보여요',
		variables: ['{유저이름}', '{서버}'],
		text: '### 그림 속 글자를 적어 주세요\n영어 대문자와 숫자 5글자예요.',
		button: '글자 적기',
		sample: { ...SAMPLE_USER }
	},
	verified: {
		label: '인증 완료',
		description: '확인을 마치면 보여요',
		variables: ['{유저이름}', '{서버}', '{역할}'],
		text: '## 인증했어요!\n{역할} 역할을 받았어요. 이제 {서버}에서 이야기해 보세요.',
		sample: { ...SAMPLE_USER, '{역할}': '@멤버' }
	},
	verifyWrong: {
		label: '글자가 다름',
		description: '캡챠 글자가 틀리면 보여요',
		variables: ['{횟수}'],
		text: '### 글자가 달라요\n새 그림으로 {횟수}번 더 해 볼 수 있어요.',
		button: '새 그림으로 다시 하기',
		sample: { ...SAMPLE_USER, '{횟수}': '2' }
	},
	verifyRest: {
		label: '잠시 쉬기',
		description: '캡챠를 여러 번 틀리면 보여요',
		variables: ['{서버}'],
		text: '### 10분 뒤에 다시 해 주세요\n글자를 여러 번 틀려서 잠깐 쉬어요. 급하면 운영진에게 확인을 부탁할 수 있어요.',
		button: '확인 부탁하기',
		sample: { ...SAMPLE_USER }
	},
	verifyExpired: {
		label: '링크 만료',
		description: '링크를 10분 동안 쓰지 않으면 보여요',
		variables: ['{서버}'],
		text: '### 확인할 시간이 지났어요\n새로 받아서 다시 확인해 주세요.',
		button: '다시 하기',
		sample: { ...SAMPLE_USER }
	},
	verifyDown: {
		label: '확인 서비스 멈춤',
		description: '확인 서비스를 쓸 수 없을 때 보여요',
		variables: ['{서버}'],
		text: '### 지금은 확인할 수 없어요\n확인 서비스가 잠시 멈췄어요. 몇 분 뒤에 다시 해 주세요.',
		button: '다시 해 보기',
		sample: { ...SAMPLE_USER }
	},
	verifyAlready: {
		label: '이미 인증함',
		description: '인증한 멤버가 또 누르면 보여요',
		variables: ['{서버}', '{역할}'],
		text: '이미 인증했어요. {서버}에서 이야기해 보세요.',
		sample: { ...SAMPLE_USER, '{역할}': '@멤버' }
	},
	verifyWait: {
		label: '새 계정',
		description: '서버 기준보다 새로 만든 계정에게 보여요',
		variables: ['{서버}', '{일수}'],
		text: '### 운영진이 먼저 확인할게요\n이 서버는 만든 지 {일수}일이 안 된 계정을 사람이 직접 확인해요. 결과는 DM으로 알려 드려요.',
		button: '확인 부탁하기',
		sample: { ...SAMPLE_USER, '{일수}': '7' }
	},
	reviewSent: {
		label: '확인 요청함',
		description: '운영진에게 확인을 부탁하면 보여요',
		variables: ['{서버}'],
		text: '### 운영진에게 전했어요\n확인이 끝나면 DM으로 알려 드려요. DM을 막아 두었다면 나중에 인증 버튼을 다시 눌러 주세요.',
		sample: { ...SAMPLE_USER }
	},
	reviewAlert: {
		label: '새 멤버 확인 알림',
		description: '알림 채널에 올라와요',
		variables: ['{유저}', '{유저이름}', '{서버}', '{일수}'],
		text: '### 확인을 기다리는 멤버가 있어요\n{유저} 님은 만든 지 **{일수}일** 된 계정이에요.',
		button: '들여보내기',
		sample: { ...SAMPLE_USER, '{일수}': '3' }
	},
	reviewDm: {
		label: '승인 DM',
		description: '운영진이 들여보내면 보내요',
		variables: ['{유저이름}', '{서버}'],
		text: '### {서버}에 들어갈 수 있어요\n운영진이 확인을 마쳤어요. 서버에서 첫인사를 남겨 보세요.',
		sample: { ...SAMPLE_USER }
	},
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

const BUTTON_LABEL_MAX_LENGTH = 40;

export const securityMessageSchema = z.object({
	text: z
		.string()
		.trim()
		.min(1, '메시지를 입력해 주세요.')
		.max(SECURITY_MESSAGE_MAX_LENGTH, `메시지는 ${SECURITY_MESSAGE_MAX_LENGTH}자까지 쓸 수 있어요.`),
	accentColor: z
		.string()
		.regex(/^#[0-9a-fA-F]{6}$/, '색은 #FF85C0처럼 적어 주세요.')
		.nullable(),
	buttonLabel: z.string().trim().max(BUTTON_LABEL_MAX_LENGTH, `버튼 글자는 ${BUTTON_LABEL_MAX_LENGTH}자까지 쓸 수 있어요.`).nullable().optional()
});

/** Texts of the web verification page. A missing field shows the default. */
export const VERIFY_PAGE_FIELDS = {
	title: { label: '제목', max: 60, text: '{서버} 인증' },
	description: { label: '설명', max: 600, text: '사람인지 확인하는 단계예요. 아래에서 확인을 마치고 버튼을 눌러 주세요.' },
	button: { label: '버튼', max: 30, text: '인증하기' },
	doneTitle: { label: '끝난 뒤 제목', max: 60, text: '인증했어요!' },
	doneDescription: { label: '끝난 뒤 설명', max: 600, text: '이제 이 창을 닫고 디스코드로 돌아가면 돼요.' }
} as const;
export type VerifyPageField = keyof typeof VERIFY_PAGE_FIELDS;
export const VERIFY_PAGE_FIELD_KEYS = Object.keys(VERIFY_PAGE_FIELDS) as VerifyPageField[];

const pageText = (field: VerifyPageField) => z.string().trim().max(VERIFY_PAGE_FIELDS[field].max).nullable().default(null);
/** Uses the picture the server has set in Discord, so it changes along with it. */
export const VERIFY_SERVER_PICTURE = 'server';
const pagePicture = z
	.union([z.literal(VERIFY_SERVER_PICTURE), z.url({ protocol: /^https?$/ }).max(500)])
	.nullable()
	.default(null);

export const verifyPageSchema = z.object({
	title: pageText('title'),
	description: pageText('description'),
	button: pageText('button'),
	doneTitle: pageText('doneTitle'),
	doneDescription: pageText('doneDescription'),
	accentColor: z
		.string()
		.regex(/^#[0-9a-fA-F]{6}$/)
		.nullable()
		.default(null),
	/** The top of the card: nothing, the server's banner, or a picture from its asset library. */
	imageUrl: pagePicture,
	/** Behind the card: nothing, the server's invite background, or a picture from its asset library. */
	backgroundUrl: pagePicture
});
export type VerifyPage = z.infer<typeof verifyPageSchema>;
export const VERIFY_PAGE_DEFAULTS: VerifyPage = verifyPageSchema.parse({});

export const verifyPageText = (page: VerifyPage, field: VerifyPageField, guildName: string): string =>
	(page[field] || VERIFY_PAGE_FIELDS[field].text).replaceAll('{서버}', () => guildName);

export type SecurityMessages = Partial<Record<SecurityMessageKey, SecurityMessage>>;

export interface SecuritySettings {
	alertChannelId: string | null;
	spamLevel: SpamLevel;
	spamAction: SpamAction;
	inviteFilter: boolean;
	trapChannelId: string | null;
	trapMessageId: string | null;
	trapAction: TrapAction;
	gateChannelId: string | null;
	gateMessageId: string | null;
	gateRoleId: string | null;
	gateMethod: VerifyMethod;
	gateMinDays: VerifyMinDays;
	gatePage: VerifyPage;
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
	gateChannelId: null,
	gateMessageId: null,
	gateRoleId: null,
	gateMethod: 'turnstile',
	gateMinDays: 0,
	gatePage: VERIFY_PAGE_DEFAULTS,
	messages: {}
};

/** The trap and verification channels and the role are missing on purpose: only the bot changes them, because it posts there and checks the role. A null message goes back to the default. */
export const securityPatchSchema = z
	.object({
		alertChannelId: nullableSnowflakeSchema,
		spamLevel: z.enum(SPAM_LEVELS),
		spamAction: z.enum(SPAM_ACTIONS),
		inviteFilter: z.boolean(),
		trapAction: z.enum(TRAP_ACTIONS),
		gateMethod: z.enum(VERIFY_METHODS),
		gateMinDays: z.literal(VERIFY_MIN_DAYS),
		gatePage: verifyPageSchema,
		messages: z.partialRecord(z.enum(SECURITY_MESSAGE_KEYS), securityMessageSchema.nullable())
	})
	.partial();
export type SecurityPatch = z.infer<typeof securityPatchSchema>;

const oneOf = <const V extends readonly string[]>(values: V, value: unknown, fallback: V[number]): V[number] =>
	(values as readonly unknown[]).includes(value) ? (value as V[number]) : fallback;

/** What settings may not be saved together, in Korean. The bot and the dashboard both ask before saving. */
export function securityProblem(settings: SecuritySettings): string | null {
	const { alertChannelId, trapChannelId, gateChannelId, gateMinDays } = settings;
	if (trapChannelId && trapChannelId === alertChannelId) return '함정 채널은 알림 채널로 쓸 수 없어요.';
	if (trapChannelId && trapChannelId === gateChannelId) return '함정 채널은 인증 채널로 쓸 수 없어요.';
	if (gateChannelId && gateMinDays > 0 && !alertChannelId) return '새 계정을 운영진이 확인하려면 알림 채널이 있어야 해요.';
	return null;
}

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
		gateChannelId: id(row.gateChannelId),
		gateMessageId: id(row.gateMessageId),
		gateRoleId: id(row.gateRoleId),
		gateMethod: oneOf(VERIFY_METHODS, row.gateMethod, SECURITY_DEFAULTS.gateMethod),
		gateMinDays: VERIFY_MIN_DAYS.find((days) => days === row.gateMinDays) ?? SECURITY_DEFAULTS.gateMinDays,
		gatePage: verifyPageSchema.safeParse(row.gatePage).data ?? VERIFY_PAGE_DEFAULTS,
		messages: readMessages(row.messages)
	};
}

export function mergeSecurityMessages(current: SecurityMessages, patch: SecurityPatch['messages']): SecurityMessages {
	const next: SecurityMessages = { ...current };
	for (const key of SECURITY_MESSAGE_KEYS) {
		const message = patch?.[key];
		if (message === undefined) continue;
		if (message === null || (message.text === SECURITY_MESSAGES[key].text && message.accentColor === null && !message.buttonLabel))
			delete next[key];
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

export const SECURITY_OPS = ['status', 'sync', 'create', 'use', 'repost', 'off', 'gateOn', 'gateRepost', 'gateOff', 'verified'] as const;
export const securityTrapActionSchema = z.discriminatedUnion('op', [
	z.object({ op: z.enum(['create', 'repost', 'off']) }),
	z.object({ op: z.literal('use'), channelId: snowflakeSchema })
]);
export const securityGateActionSchema = z.discriminatedUnion('op', [
	z.object({ op: z.enum(['gateRepost', 'gateOff']) }),
	/** Also moves the message or changes the role while verification is on. */
	z.object({ op: z.literal('gateOn'), channelId: snowflakeSchema, roleId: snowflakeSchema })
]);

export const securityRequestSchema = z.object({
	requestId: z.string().uuid(),
	guildId: redisIdSchema,
	op: z.enum(SECURITY_OPS),
	channelId: redisIdSchema.optional(),
	roleId: redisIdSchema.optional(),
	/** With `verified`: who passed the web page. */
	userId: redisIdSchema.optional()
});
export type SecurityRequest = z.infer<typeof securityRequestSchema>;

export const securityStatusSchema = z.object({
	/** Korean names of the permissions the bot lacks for what is turned on. */
	missingPermissions: z.array(z.string()),
	permissionUrl: z.string().nullable(),
	/** Hashes of the pictures the server has set in Discord. */
	guildImages: z.object({ banner: z.string().nullable(), splash: z.string().nullable() }).optional()
});
export type SecurityStatus = z.infer<typeof securityStatusSchema>;

export const securityResponseSchema = z.object({
	requestId: z.string().uuid(),
	guildId: redisIdSchema,
	error: z.string().optional(),
	status: securityStatusSchema.optional()
});
