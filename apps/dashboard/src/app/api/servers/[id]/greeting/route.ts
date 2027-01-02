import { NextResponse } from "next/server";
import { Prisma } from "@sirubot/prisma";
import { GREETING_RENDER_BODY_BYTES, type GreetingConfig, greetingConfigInputSchema, validateGreetingConfig } from "@sirubot/utils/memberGreeting";
import { z } from "zod";

import { createGuildApiHandler } from "@/lib/api-handler";
import { notifyGuildSettingsChanged } from "@/lib/data-api/client";
import { db } from "@/lib/db";
import { READ_RATE, WRITE_RATE } from "@/lib/rate-limit";
import { parseSettingBody } from "@/lib/schemas";
import type { GreetingPair } from "@/types/member-greeting";

const ALLOWED_KEYS = ["welcome", "goodbye"] as const;

const patchSchema = z.object({
	welcome: greetingConfigInputSchema.nullable().optional(),
	goodbye: greetingConfigInputSchema.nullable().optional(),
});

function readConfig(value: unknown): GreetingConfig | null {
	if (value === null || value === undefined) return null;
	return validateGreetingConfig(value);
}

async function readPair(id: string): Promise<GreetingPair> {
	const guild = await db.guild.findUnique({ where: { id }, select: { welcome: true, goodbye: true } });
	return { welcome: readConfig(guild?.welcome), goodbye: readConfig(guild?.goodbye) };
}

function asJsonWrite(value: GreetingConfig | null | undefined) {
	return value === null ? Prisma.DbNull : value;
}

export const GET = createGuildApiHandler({
	role: "manage",
	rate: READ_RATE,
	key: "greeting-get",
	handler: async ({ guildId }) => {
		return NextResponse.json(await readPair(guildId));
	},
});

export const PATCH = createGuildApiHandler({
	role: "manage",
	rate: WRITE_RATE,
	key: "greeting-patch",
	// 입장과 퇴장 카드를 함께 저장할 수 있어요.
	maxBodyBytes: 2 * GREETING_RENDER_BODY_BYTES,
	handler: async ({ guildId, request }) => {
		const body = await parseSettingBody(request, patchSchema, ALLOWED_KEYS);
		if (!body.ok) return body.response;

		const data = body.data;
		if ("welcome" in data || "goodbye" in data) {
			const { welcome, goodbye } = data;
			await db.guild.upsert({
				where: { id: guildId },
				create: { id: guildId, welcome: asJsonWrite(welcome), goodbye: asJsonWrite(goodbye) },
				update: {
					...(welcome !== undefined ? { welcome: asJsonWrite(welcome) } : {}),
					...(goodbye !== undefined ? { goodbye: asJsonWrite(goodbye) } : {}),
				},
			});
		}

		const pair = await readPair(guildId);

		notifyGuildSettingsChanged(guildId).catch((error) => {
			console.warn(`Failed to notify guild settings change (guild ${guildId}):`, error);
		});

		return NextResponse.json(pair);
	},
});
