import { SECURITY_MESSAGE_KEYS } from '@sirubot/utils/security';
import { defineCustomId, field } from '../../../lib/customId.ts';

const incident = { incidentId: field.token({ maxLength: 36 }) };

/** Buttons under an alert. */
export const securityId = defineCustomId({
	namespace: 'security',
	version: 1,
	actions: { evidence: incident, release: incident, ban: incident, banYes: incident, banNo: {} }
});

export const SECURITY_PAGES = ['home', 'spam', 'trap', 'trapOff', 'messages'] as const;
export type SecurityPage = (typeof SECURITY_PAGES)[number];

const messageKey = { key: field.oneOf(SECURITY_MESSAGE_KEYS) };

export const securitySettingsId = defineCustomId({
	namespace: 'security-settings',
	version: 1,
	actions: {
		page: { page: field.oneOf(SECURITY_PAGES) },
		alertChannel: {},
		spamLevel: {},
		spamAction: {},
		invite: { on: field.oneOf(['on', 'off']) },
		trapCreate: {},
		trapPick: {},
		trapUse: { channelId: field.snowflake() },
		trapAction: {},
		trapRepost: {},
		trapDisable: {},
		message: {},
		messageEdit: messageKey,
		messageReset: messageKey,
		messageForm: messageKey
	}
});

export const MESSAGE_FIELDS = { text: 'text', color: 'color' } as const;
