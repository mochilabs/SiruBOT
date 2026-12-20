import { BOT_MODULES, type BotModuleId, featureModule } from "@sirubot/utils/modules";
import { ONBOARDING_INTENTS, type OnboardingIntentId, sanitizeIntents } from "@sirubot/utils/onboarding";

export const ACTIVATION_WINDOW_MS = 24 * 60 * 60_000;

export interface LifecycleRow {
	joinedAt: Date;
	firstUseAt: Date | null;
	leftAt: Date | null;
}

export interface UsageGroupRow {
	feature: string;
	count: number;
}

export interface ActivationSummary {
	joined: number;
	activated: number;
	stillIn: number;
	rate: number | null;
}

export interface ModuleUsage {
	id: BotModuleId;
	label: string;
	emoji: string;
	uses: number;
}

export interface PlaybackUsage {
	type: string;
	count: number;
}

export interface IntentLifecycleRow {
	intents: readonly string[];
	firstUseAt: Date | null;
}

export interface IntentDistributionItem {
	id: OnboardingIntentId | "none";
	label: string;
	count: number;
}

export interface IntentActivationItem {
	id: OnboardingIntentId;
	label: string;
	guilds: number;
	firstUsed: number;
	rate: number | null;
}

export interface UsageSummary {
	activation: ActivationSummary;
	modules: ModuleUsage[];
	playback: PlaybackUsage[];
	intentDistribution: IntentDistributionItem[];
	intentActivation: IntentActivationItem[];
}

export type AdminUsageResponse = UsageSummary & { activationDays: number; usageDays: number };

export function summarizeActivation(rows: readonly LifecycleRow[]): ActivationSummary {
	const activated = rows.filter((r) => r.firstUseAt !== null && r.firstUseAt.getTime() - r.joinedAt.getTime() <= ACTIVATION_WINDOW_MS).length;
	return {
		joined: rows.length,
		activated,
		stillIn: rows.filter((r) => r.leftAt === null).length,
		rate: rows.length > 0 ? activated / rows.length : null,
	};
}

export function summarizeModules(rows: readonly UsageGroupRow[]): ModuleUsage[] {
	const uses = new Map<BotModuleId, number>();
	for (const row of rows) {
		if (row.feature.startsWith("playback:") || row.feature === "onboarding:sent") continue;
		const moduleId = featureModule(row.feature);
		if (!moduleId) continue;
		uses.set(moduleId, (uses.get(moduleId) ?? 0) + row.count);
	}
	return BOT_MODULES.map((m) => ({
		id: m.id,
		label: m.label,
		emoji: m.emoji,
		uses: uses.get(m.id) ?? 0,
	}));
}

export function summarizePlayback(rows: readonly UsageGroupRow[]): PlaybackUsage[] {
	const totals = new Map<string, number>();
	for (const row of rows) {
		if (!row.feature.startsWith("playback:")) continue;
		const type = row.feature.slice("playback:".length);
		totals.set(type, (totals.get(type) ?? 0) + row.count);
	}
	return [...totals.entries()].map(([type, count]) => ({ type, count })).sort((a, b) => b.count - a.count);
}

export function summarizeIntentDistribution(rows: readonly IntentLifecycleRow[]): IntentDistributionItem[] {
	const picks = rows.map((r) => sanitizeIntents(r.intents));
	const byIntent = ONBOARDING_INTENTS.map((i) => ({
		id: i.id,
		label: i.label,
		count: picks.filter((p) => p.includes(i.id)).length,
	}));
	return [...byIntent, { id: "none", label: "고르지 않음", count: picks.filter((p) => p.length === 0).length }];
}

export function summarizeIntentActivation(rows: readonly IntentLifecycleRow[]): IntentActivationItem[] {
	const picks = rows.map((r) => ({ intents: sanitizeIntents(r.intents), used: r.firstUseAt !== null }));
	return ONBOARDING_INTENTS.map((i) => {
		const withIntent = picks.filter((p) => p.intents.includes(i.id));
		const firstUsed = withIntent.filter((p) => p.used).length;
		return {
			id: i.id,
			label: i.label,
			guilds: withIntent.length,
			firstUsed,
			rate: withIntent.length > 0 ? firstUsed / withIntent.length : null,
		};
	});
}
