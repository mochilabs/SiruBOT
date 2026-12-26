"use client";

import { type OnboardingIntentId, sanitizeIntents } from "@sirubot/utils/onboarding";

import { toApiError, toError } from "@/lib/api-error";
import { createApiFetcher, useGuildResource } from "@/lib/swr";

export interface ServerOnboarding {
	intents: OnboardingIntentId[];
	dismissed: boolean;
	botPresent: boolean;
}

const FALLBACK_ERROR = "온보딩 정보를 불러오지 못했어요.";
const onboardingFetcher = createApiFetcher<ServerOnboarding>(FALLBACK_ERROR, { sessionRetry: true });

export const BOT_POLL_INTERVAL_MS = 1_000;

export function useServerOnboarding(guildId: string, options: { enabled?: boolean; poll?: boolean } = {}) {
	const { enabled = true, poll = false } = options;
	const { data, error, isLoading, mutate, guildUrl, redirectToLogin } = useGuildResource<ServerOnboarding>(guildId, "/onboarding", {
		enabled,
		fetcher: onboardingFetcher,
		refreshInterval: poll ? BOT_POLL_INTERVAL_MS : undefined,
	});

	const send = async (body: { intents: OnboardingIntentId[] } | { dismiss: true }, fallback: string) => {
		const res = await fetch(guildUrl, {
			method: "PATCH",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(body),
		});
		if (!res.ok) {
			const apiError = await toApiError(res, fallback);
			if (apiError.status === 401) redirectToLogin();
			throw apiError;
		}
	};

	const saveIntents = async (intents: readonly OnboardingIntentId[]) => {
		const next = sanitizeIntents(intents);
		await send({ intents: next }, "목적을 저장하지 못했어요.");
		await mutate((prev) => (prev ? { ...prev, intents: next } : prev), { revalidate: false });
	};

	const dismiss = async () => {
		await send({ dismiss: true }, "시작하기 카드를 닫지 못했어요.");
		await mutate((prev) => (prev ? { ...prev, dismissed: true } : prev), { revalidate: false });
	};

	return {
		data: data ?? null,
		error: error ? toError(error, FALLBACK_ERROR) : null,
		isLoading,
		reload: () => void mutate(),
		saveIntents,
		dismiss,
	};
}
