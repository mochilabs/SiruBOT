import { z } from 'zod';
import { nullableSnowflakeSchema as nullableSnowflake, snowflakeSchema as snowflake } from './snowflake.js';

export const ticketStatusSchema = z.enum(['open', 'closed']);
export type TicketStatus = z.infer<typeof ticketStatusSchema>;

// schema.prisma의 TicketConfig 기본값과 같아야 해요 (ticket.test.ts가 확인해요).
const DEFAULT_PANEL_TITLE = '문의하기';
const DEFAULT_PANEL_DESCRIPTION = '버튼을 누르면 스태프와 나만 보는 채널이 열려요.';

const ticketConfigBaseSchema = z.object({
	enabled: z.boolean(),
	categoryId: nullableSnowflake,
	supportRoleIds: z.array(snowflake, '역할 ID 목록이 올바르지 않아요.').max(10, '담당자 역할은 최대 10개까지 설정할 수 있어요.'),
	logChannelId: nullableSnowflake,
	maxOpenPerUser: z.number().int('티켓 수는 정수여야 해요.').min(1, '동시 티켓은 1개 이상이어야 해요.').max(5, '동시 티켓은 최대 5개까지예요.'),
	panelTitle: z.string().min(1, '패널 제목을 입력해 주세요.').max(100, '제목은 100자 이하여야 해요.'),
	panelDescription: z.string().min(1, '패널 안내문을 입력해 주세요.').max(1000, '안내문은 1000자 이하여야 해요.'),
	panelChannelId: nullableSnowflake,
	panelMessageId: nullableSnowflake
});

export const ticketConfigSchema = z.object({
	enabled: z.boolean().default(false),
	categoryId: nullableSnowflake.optional().default(null),
	supportRoleIds: z.array(snowflake, '역할 ID 목록이 올바르지 않아요.').max(10, '담당자 역할은 최대 10개까지 설정할 수 있어요.').default([]),
	logChannelId: nullableSnowflake.optional().default(null),
	maxOpenPerUser: z
		.number()
		.int('티켓 수는 정수여야 해요.')
		.min(1, '동시 티켓은 1개 이상이어야 해요.')
		.max(5, '동시 티켓은 최대 5개까지예요.')
		.default(1),
	panelTitle: z.string().min(1, '패널 제목을 입력해 주세요.').max(100, '제목은 100자 이하여야 해요.').default(DEFAULT_PANEL_TITLE),
	panelDescription: z
		.string()
		.min(1, '패널 안내문을 입력해 주세요.')
		.max(1000, '안내문은 1000자 이하여야 해요.')
		.default(DEFAULT_PANEL_DESCRIPTION),
	panelChannelId: nullableSnowflake.optional().default(null),
	panelMessageId: nullableSnowflake.optional().default(null)
});

export type TicketConfig = z.infer<typeof ticketConfigSchema>;

export const ticketConfigPatchSchema = ticketConfigBaseSchema.partial();
export type TicketConfigPatch = z.infer<typeof ticketConfigPatchSchema>;

export const TICKET_CONFIG_DEFAULTS: TicketConfig = {
	enabled: false,
	categoryId: null,
	supportRoleIds: [],
	logChannelId: null,
	maxOpenPerUser: 1,
	panelTitle: DEFAULT_PANEL_TITLE,
	panelDescription: DEFAULT_PANEL_DESCRIPTION,
	panelChannelId: null,
	panelMessageId: null
};

export function formatTicketChannelName(ticketNumber: number): string {
	return `ticket-${String(ticketNumber).padStart(4, '0')}`;
}

export const ticketCloseRequestSchema = z.object({
	requestId: z.string().uuid(),
	guildId: snowflake,
	ticketId: z.string().min(1).max(64),
	userId: snowflake,
	reason: z.string().trim().max(200).optional()
});
export type TicketCloseRequest = z.infer<typeof ticketCloseRequestSchema>;

export const ticketCloseResponseSchema = z.object({
	requestId: z.string().uuid(),
	guildId: snowflake,
	error: z.string().optional()
});
export type TicketCloseResponse = z.infer<typeof ticketCloseResponseSchema>;
