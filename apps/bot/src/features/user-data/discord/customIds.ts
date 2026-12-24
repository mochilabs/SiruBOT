import { defineCustomId, field } from '../../../lib/customId.ts';
import { PROFILE_STYLES } from '../../../lib/screenIds.ts';

export const aiMemoryId = defineCustomId({
	namespace: 'ai-memory',
	version: 1,
	actions: { open: {}, toggle: {}, clear: {}, forget: {} }
});

export const privacyId = defineCustomId({ namespace: 'privacy', version: 1, actions: { settings: {}, account: {} } });

const userId = field.snowflake();
const kind = field.oneOf(['user', 'server']);

// style은 프로필 카드로 돌아갈 때 보던 모양을 되살려요
export const avatarId = defineCustomId({
	namespace: 'avatar',
	version: 1,
	actions: { show: { userId, kind, style: field.oneOf(PROFILE_STYLES) }, share: { userId, kind } }
});
