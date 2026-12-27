import { SECURITY_MESSAGE_KEYS } from '@sirubot/utils/security';
import { defineCustomId, field } from '../../../lib/customId.ts';

const incident = { incidentId: field.token({ maxLength: 36 }) };

/** Buttons under an alert. */
export const securityId = defineCustomId({
	namespace: 'security',
	version: 1,
	actions: { evidence: incident, release: incident, ban: incident, banYes: incident, banNo: {} }
});

const member = { userId: field.snowflake() };

/** What new members press, and staff under a review request. */
export const verifyId = defineCustomId({
	namespace: 'verify',
	version: 1,
	actions: {
		start: {},
		answer: {},
		form: {},
		help: {},
		approve: member,
		kick: member,
		kickYes: { ...member, messageId: field.snowflake() },
		kickNo: {}
	}
});
export const VERIFY_ANSWER_FIELD = 'answer';

export const SECURITY_PAGES = ['home', 'gate', 'gateOff', 'spam', 'trap', 'trapOff', 'messages'] as const;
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
		gateChannel: { roleId: field.nullable(field.snowflake()) },
		gateRole: { channelId: field.nullable(field.snowflake()) },
		gatePost: { channelId: field.snowflake(), roleId: field.snowflake() },
		gateRepost: {},
		gateMethod: {},
		gateMinDays: {},
		gateDisable: {},
		message: {},
		messageEdit: messageKey,
		messageReset: messageKey,
		messageForm: messageKey
	}
});

export const MESSAGE_FIELDS = { text: 'text', color: 'color', button: 'button' } as const;
