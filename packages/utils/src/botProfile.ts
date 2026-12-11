import { z } from 'zod';

export const botProfileStateSchema = z.object({
	guildId: z.string().min(1).max(32),
	nickname: z.string().nullable(),
	username: z.string(),
	guildAvatarUrl: z.string().nullable(),
	guildBannerUrl: z.string().nullable(),
	globalAvatarUrl: z.string().nullable(),
	canChangeNickname: z.boolean(),
	lastApply: z.object({ ok: z.boolean(), error: z.string().nullable(), at: z.number() }).nullable().default(null),
	updatedAt: z.number()
});
export type BotProfileStatePayload = z.infer<typeof botProfileStateSchema>;
