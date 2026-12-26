import { NextResponse } from 'next/server';
import type { StarboardSettings as StarboardSettingsRow } from '@sirubot/prisma';
import { STARBOARD_SETTINGS_DEFAULTS, type StarboardSettings,starboardSettingsPatchSchema } from '@sirubot/utils/starboard';

import { createGuildApiHandler } from '@/lib/api-handler';
import { rejectForeignChannel } from '@/lib/data-api/channel-ownership';
import { notifyGuildSettingsChanged } from '@/lib/data-api/client';
import { db } from '@/lib/db';
import { READ_RATE, WRITE_RATE } from '@/lib/rate-limit';

function toSettings(row: StarboardSettingsRow | null): StarboardSettings {
	if (!row) return STARBOARD_SETTINGS_DEFAULTS;
	return {
		channelId: row.channelId,
		emoji: row.emoji,
		threshold: row.threshold,
		excludeSelf: row.excludeSelf,
		ignoredChannelIds: row.ignoredChannelIds
	};
}

export const GET = createGuildApiHandler({
	role: 'manage',
	rate: READ_RATE,
	key: 'starboard-settings-get',
	handler: async ({ guildId }) => {
		const row = await db.starboardSettings.findUnique({ where: { guildId } });
		return NextResponse.json(toSettings(row));
	}
});

export const PUT = createGuildApiHandler({
	role: 'manage',
	rate: WRITE_RATE,
	key: 'starboard-settings-put',
	schema: starboardSettingsPatchSchema,
	handler: async ({ guildId, data: body }) => {
		const data = { ...body };
		delete data.excludeNsfw;
		const rejected = await rejectForeignChannel(guildId, data.channelId);
		if (rejected) return rejected;

		await db.guild.upsert({ where: { id: guildId }, create: { id: guildId }, update: {} });

		const row = await db.starboardSettings.upsert({
			where: { guildId },
			create: { guildId, ...data },
			update: data
		});

		notifyGuildSettingsChanged(guildId).catch((error) => {
			console.warn(`Failed to notify starboard settings change (guild ${guildId}):`, error);
		});

		return NextResponse.json(toSettings(row));
	}
});
