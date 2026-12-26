import type { Prisma } from '@sirubot/prisma';
import { DEFAULT_GREETINGS, validateGreetingConfig, type GreetingConfig } from '@sirubot/utils';
import type { GuildSettingsStore } from './store.ts';

export async function getWelcomeGreeting(store: GuildSettingsStore, guildId: string): Promise<GreetingConfig | null> {
	const guild = await store.getGuild(guildId);
	return validateGreetingConfig(guild.welcome);
}

/** Turns the welcome greeting on for a channel, keeping an existing template or starting from the default one. */
export async function enableWelcomeGreeting(store: GuildSettingsStore, guildId: string, channelId: string): Promise<GreetingConfig> {
	const base = (await getWelcomeGreeting(store, guildId)) ?? structuredClone(DEFAULT_GREETINGS.welcome);
	const next: GreetingConfig = { ...base, enabled: true, channelId };
	await store.upsertData(guildId, { welcome: next as Prisma.InputJsonValue });
	return next;
}

/** Turns the welcome greeting off while preserving the saved channel and template. */
export async function disableWelcomeGreeting(store: GuildSettingsStore, guildId: string): Promise<GreetingConfig | null> {
	const current = await getWelcomeGreeting(store, guildId);
	if (!current) return null;
	const next: GreetingConfig = { ...current, enabled: false };
	await store.upsertData(guildId, { welcome: next as Prisma.InputJsonValue });
	return next;
}
