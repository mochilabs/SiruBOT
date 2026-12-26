import { onboardingIntentsSetEvent } from '@sirubot/utils';
import { createRedisEventListener, type RedisBinding } from '../../lib/redisResponder.ts';
import { syncWelcomeMessage } from './onboardingFlow.ts';

export function createOnboardingIntentsSetListener(): RedisBinding {
	return createRedisEventListener(onboardingIntentsSetEvent, async ({ event, logger }) => {
		await syncWelcomeMessage(event.guildId, logger);
	});
}
