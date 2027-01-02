import { NextResponse } from 'next/server';
import { TICKET_CONFIG_DEFAULTS, ticketConfigPatchSchema } from '@sirubot/utils/ticket';

import { createGuildApiHandler } from '@/lib/api-handler';
import { notifyGuildSettingsChanged } from '@/lib/data-api/client';
import { db } from '@/lib/db';
import { READ_RATE, WRITE_RATE } from '@/lib/rate-limit';
import { parseSettingBody } from '@/lib/schemas';

const ALLOWED_PATCH_KEYS = [
	'enabled',
	'categoryId',
	'supportRoleIds',
	'logChannelId',
	'maxOpenPerUser',
	'panelTitle',
	'panelDescription',
	'panelChannelId',
	'panelMessageId'
];

export const GET = createGuildApiHandler({
	role: 'manage',
	rate: READ_RATE,
	key: 'ticket-settings-get',
	handler: async ({ guildId }) => {
		const config = await db.ticketConfig.findUnique({
			where: { guildId },
			select: {
				enabled: true,
				categoryId: true,
				supportRoleIds: true,
				logChannelId: true,
				maxOpenPerUser: true,
				panelTitle: true,
				panelDescription: true,
				panelChannelId: true,
				panelMessageId: true
			}
		});

		if (!config) {
			return NextResponse.json({
				guildId,
				...TICKET_CONFIG_DEFAULTS
			});
		}

		return NextResponse.json(config);
	}
});

export const PUT = createGuildApiHandler({
	role: 'manage',
	rate: WRITE_RATE,
	key: 'ticket-settings-put',
	handler: async ({ guildId, request }) => {
		const body = await parseSettingBody(request, ticketConfigPatchSchema, ALLOWED_PATCH_KEYS);
		if (!body.ok) return body.response;

		const data = body.data;

		await db.guild.upsert({
			where: { id: guildId },
			create: { id: guildId },
			update: {}
		});

		const updated = await db.ticketConfig.upsert({
			where: { guildId },
			create: {
				guildId,
				...TICKET_CONFIG_DEFAULTS,
				...data
			},
			update: data
		});

		notifyGuildSettingsChanged(guildId).catch((error) => {
			console.warn(`Failed to notify ticket config change (guild ${guildId}):`, error);
		});

		return NextResponse.json(updated);
	}
});
