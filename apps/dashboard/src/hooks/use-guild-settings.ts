"use client";

import { useState } from "react";

import { diffFormFields, useResourceForm } from "@/hooks/use-resource-form";
import { toApiError, toError } from "@/lib/api-error";
import { createApiFetcher, useGuildResource } from "@/lib/swr";
import { withPending } from "@/lib/with-pending";
import type { DiscordChannelSummary, DiscordRoleSummary } from "@/types/discord";
import type { GuildSettings } from "@/types/settings";
const settingsFetcher = createApiFetcher<GuildSettings>("설정을 불러오지 못했어요.", { sessionRetry: true });

export function useGuildSettings(guildId: string, enabled = true) {
	const { data, error, isLoading, mutate, guildUrl, redirectToLogin } = useGuildResource<GuildSettings>(guildId, "/settings", {
		enabled,
		fetcher: settingsFetcher,
	});
	const [saving, setSaving] = useState(false);

	const save = async (patch: Partial<GuildSettings>): Promise<GuildSettings> => {
		return await withPending(setSaving, async () => {
			const res = await fetch(guildUrl, {
				method: "PUT",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(patch),
			});
			if (!res.ok) {
				const apiError = await toApiError(res, "설정을 저장하지 못했어요.");
				if (apiError.status === 401) redirectToLogin();
				throw apiError;
			}
			const next = (await res.json()) as GuildSettings;
			await mutate(next, { revalidate: false });
			return next;
		});
	};

	const reload = () => {
		// bound mutate()로 dedupingInterval 내 재시도 묵살 방지
		void mutate();
	};

	const syncCache = (fields: Partial<GuildSettings>) => {
		void mutate((prev) => (prev ? { ...prev, ...fields } : prev), { revalidate: false });
	};

	return {
		settings: data ?? null,
		isLoading,
		error: error ? toError(error, "설정을 불러오지 못했어요.") : null,
		saving,
		save,
		syncCache,
		reload,
	};
}

function diffSettingsPatch<T extends Partial<GuildSettings>>(form: T, baseline: T): Partial<GuildSettings> {
	const patch: Partial<GuildSettings> = diffFormFields(form, baseline);
	// Send paired transition toggles together so normalizeMixerToggles always sees the intended mode.
	if (
		("crossfadeEnabled" in patch || "automixEnabled" in patch) &&
		"crossfadeEnabled" in form &&
		"automixEnabled" in form
	) {
		patch.crossfadeEnabled = form.crossfadeEnabled;
		patch.automixEnabled = form.automixEnabled;
	}
	return patch;
}

/** mapSettings는 안정 참조(모듈 수준 함수)로 전달해야 함 */
export function useSettingsForm<T extends Partial<GuildSettings>>(
	guildId: string,
	mapSettings: (settings: GuildSettings) => T,
) {
	const { settings, isLoading, error, save, syncCache, reload } = useGuildSettings(guildId);
	const resource = useResourceForm<T, GuildSettings, Partial<GuildSettings>>({
		data: settings ?? undefined,
		map: mapSettings,
		save,
		toPayload: diffSettingsPatch,
	});
	const { commitExternal: commitDraft, restoreExternal: restoreDraft, ...rest } = resource;

	const commitExternal = (fields: Partial<T>) => {
		commitDraft(fields);
		syncCache(fields);
	};

	const restoreExternal = (formFields: Partial<T>, baselineFields: Partial<T>) => {
		restoreDraft(formFields, baselineFields);
		syncCache(baselineFields);
	};

	return {
		...rest,
		isLoading,
		error,
		commitExternal,
		restoreExternal,
		reload,
	};
}

export interface ChannelsPayload {
	channels: DiscordChannelSummary[];
}

export interface RolesPayload {
	roles: DiscordRoleSummary[];
}

const channelsFetcher = createApiFetcher<ChannelsPayload>("목록을 불러오지 못했어요.", { sessionRetry: true });
const rolesFetcher = createApiFetcher<RolesPayload>("목록을 불러오지 못했어요.", { sessionRetry: true });

export function useGuildChannels(guildId: string, enabled = true) {
	const { data, error, isLoading, mutate } = useGuildResource<ChannelsPayload>(guildId, "/channels", { enabled, fetcher: channelsFetcher });

	return {
		channels: data?.channels ?? null,
		isLoading,
		error: error ? toError(error, "봇에서 채널 목록을 불러오지 못했어요.") : null,
		reload: () => void mutate(),
	};
}

export function useGuildRoles(guildId: string, enabled = true) {
	const { data, error, isLoading, mutate } = useGuildResource<RolesPayload>(guildId, "/roles", { enabled, fetcher: rolesFetcher });

	return {
		roles: data?.roles ?? null,
		isLoading,
		error: error ? toError(error, "봇에서 역할 목록을 불러오지 못했어요.") : null,
		reload: () => void mutate(),
	};
}
