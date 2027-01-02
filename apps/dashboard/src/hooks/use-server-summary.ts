"use client";

import { ApiError, toError } from "@/lib/api-error";
import { type ServerSummary, serverSummarySchema } from "@/lib/server-summary-schema";
import { createApiFetcher, useGuildResource } from "@/lib/swr";

const FALLBACK_ERROR = "상태를 불러오지 못했어요.";
const rawSummaryFetcher = createApiFetcher<unknown>(FALLBACK_ERROR, { sessionRetry: true });

export async function fetchServerSummary(url: string): Promise<ServerSummary> {
	const raw = await rawSummaryFetcher(url);
	const parsed = serverSummarySchema.safeParse(raw);
	if (!parsed.success) {
		throw new ApiError(FALLBACK_ERROR, true);
	}
	return parsed.data;
}

export function useServerSummary(guildId: string, enabled = true) {
	const { data, error, isLoading, mutate } = useGuildResource<ServerSummary>(guildId, "/summary", {
		enabled,
		fetcher: fetchServerSummary,
	});

	const patch = (updater: (prev: ServerSummary) => ServerSummary) => {
		void mutate((prev) => (prev ? updater(prev) : prev), { revalidate: false });
	};

	const reload = () => {
		void mutate();
	};

	return {
		data: data ?? null,
		error: error ? toError(error, FALLBACK_ERROR) : null,
		isLoading,
		patch,
		reload,
	};
}
