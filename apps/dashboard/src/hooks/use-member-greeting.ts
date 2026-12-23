"use client";

import { useEffect, useRef, useState } from "react";
import { DEFAULT_GREETINGS, type GreetingConfig, type GreetingKind } from "@sirubot/utils/memberGreeting";

import { ApiError, toApiError, toError } from "@/lib/api-error";
import { createApiFetcher, fetchWithSessionRetry, useGuildResource } from "@/lib/swr";
import { withPending } from "@/lib/with-pending";
import type { GreetingPair, GreetingTestResult, GreetingTestStatus } from "@/types/member-greeting";

type TestTicket = { kind: GreetingKind; requestId: string; at: number };

const TEST_TIMEOUT_MS = 20_000;

export type GreetingToggleField = "enabled" | "useImage";

function stableJson(value: unknown): string {
	return JSON.stringify(value, (_key, item: unknown) =>
		item && typeof item === "object" && !Array.isArray(item)
			? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b)))
			: item,
	);
}

export const sameGreetingConfig = (a: GreetingConfig, b: GreetingConfig): boolean => stableJson(a) === stableJson(b);

export function toggleChanges(base: GreetingConfig, defaults: GreetingConfig, field: GreetingToggleField, value: boolean): Partial<GreetingConfig> {
	if (field === "useImage" && value && !base.image) return { useImage: true, image: defaults.image };
	return { [field]: value };
}

const greetingFetcher = createApiFetcher<GreetingPair>("인사 설정을 불러오지 못했어요.", { sessionRetry: true });
const statusFetcher = createApiFetcher<GreetingTestStatus>("테스트 전송 결과를 불러오지 못했어요.", { sessionRetry: true });

async function patchGreeting(
	url: string,
	body: Partial<Record<GreetingKind, GreetingConfig>>,
	onUnauthorized: () => void,
): Promise<GreetingPair> {
	const res = await fetchWithSessionRetry(url, {
		method: "PATCH",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	});
	if (!res.ok) {
		const apiError = await toApiError(res, "인사 설정을 저장하지 못했어요.");
		if (apiError.status === 401) onUnauthorized();
		throw apiError;
	}
	return (await res.json()) as GreetingPair;
}

function useGreetingTest(guildId: string, guildUrl: string, redirectToLogin: () => void) {
	const [tickets, setTickets] = useState<TestTicket[]>([]);
	const [testResults, setTestResults] = useState<Record<GreetingKind, GreetingTestResult | null>>({
		welcome: null,
		goodbye: null,
	});

	const polling = tickets.length > 0;
	const { data: status, mutate: mutateStatus } = useGuildResource<GreetingTestStatus>(guildId, "/greeting/status", {
		fetcher: statusFetcher,
		enabled: polling,
		refreshInterval: 1_000,
	});

	useEffect(() => {
		if (!polling) return;
		const now = Date.now();
		const resolve = (ticket: TestTicket, result: GreetingTestResult) => {
			setTestResults((prev) => ({ ...prev, [ticket.kind]: result }));
		};
		const remove = (matched: TestTicket[]) => {
			setTickets((prev) => prev.filter((t) => !matched.includes(t)));
		};

		const matched = status?.found && status.requestId ? tickets.filter((t) => status.requestId === t.requestId) : [];
		const expired = tickets.filter((t) => now - t.at > TEST_TIMEOUT_MS);

		if (matched.length > 0) {
			for (const ticket of matched) {
				const ok = status?.ok === true;
				resolve(ticket, { ok, error: ok ? null : (status?.error ?? "테스트 메시지를 보내지 못했어요.") });
			}
			remove(matched);
			return;
		}
		if (expired.length > 0) {
			for (const ticket of expired) {
				resolve(ticket, { ok: false, error: "테스트 전송 결과를 확인하지 못했어요. Discord 채널을 직접 확인해 주세요.", timedOut: true });
			}
			remove(expired);
		}
	}, [polling, status, tickets]);

	const startTest = async (kind: GreetingKind): Promise<void> => {
		const res = await fetchWithSessionRetry(`${guildUrl}/test`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ kind }),
		});
		if (!res.ok) {
			const apiError = await toApiError(res, "테스트 전송을 요청하지 못했어요.");
			if (apiError.status === 401) redirectToLogin();
			throw apiError;
		}
		const body = (await res.json()) as { requestId?: unknown };
		const requestId = body.requestId;
		if (typeof requestId !== "string" || requestId.length === 0) {
			throw new ApiError("테스트 전송 요청이 반영되지 않았어요. 잠시 후 다시 시도해 주세요.", true);
		}
		setTestResults((prev) => ({ ...prev, [kind]: null }));
		setTickets((prev) => [...prev, { kind, requestId, at: Date.now() }]);
		void mutateStatus();
	};

	return {
		testPending: (kind: GreetingKind) => tickets.some((ticket) => ticket.kind === kind),
		testResults,
		startTest,
	};
}

export function useGreetingKind(guildId: string, kind: GreetingKind) {
	const { data: pair, error, isLoading, mutate, guildUrl, redirectToLogin } = useGuildResource<GreetingPair>(guildId, "/greeting", {
		fetcher: greetingFetcher,
	});

	const [draft, setDraft] = useState<GreetingConfig | null>(null);
	const draftRef = useRef<GreetingConfig | null>(null);
	const touchedRef = useRef(false);
	const prevKindRef = useRef(kind);
	const latestPairRef = useRef<GreetingPair | null>(null);

	useEffect(() => {
		latestPairRef.current = pair ?? null;
	}, [pair]);

	useEffect(() => {
		if (prevKindRef.current !== kind) {
			prevKindRef.current = kind;
			touchedRef.current = false;
			draftRef.current = null;
			setDraft(null);
		}
		if (!pair) return;
		if (!touchedRef.current || !draftRef.current) {
			const next = pair[kind] ?? DEFAULT_GREETINGS[kind];
			draftRef.current = next;
			setDraft(next);
		}
	}, [pair, kind]);

	const [saving, setSaving] = useState(false);
	const savingRef = useRef(false);
	const markSaving = (next: boolean) => {
		savingRef.current = next;
		setSaving(next);
	};

	const patch = (next: GreetingConfig) => {
		if (savingRef.current) return;
		touchedRef.current = true;
		draftRef.current = next;
		setDraft(next);
	};

	const previewField = (fields: Partial<GreetingConfig>) => {
		const prev = draftRef.current;
		if (!prev) return;
		const updated = { ...prev, ...fields };
		draftRef.current = updated;
		setDraft(updated);
	};

	const writeTailRef = useRef<Promise<unknown>>(Promise.resolve());
	const enqueue = <T,>(run: () => Promise<T>): Promise<T> => {
		const request = writeTailRef.current.then(run, run);
		writeTailRef.current = request.catch(() => undefined);
		return request;
	};

	const writeToggle = async (field: GreetingToggleField, value: boolean): Promise<GreetingPair> => {
		const base = latestPairRef.current?.[kind] ?? DEFAULT_GREETINGS[kind];
		const changes = toggleChanges(base, DEFAULT_GREETINGS[kind], field, value);
		const saved = await patchGreeting(guildUrl, { [kind]: { ...base, ...changes } }, redirectToLogin);
		latestPairRef.current = saved;
		await mutate(saved, { revalidate: false });
		const current = draftRef.current;
		if (current) {
			const fields = field === "useImage" ? { useImage: value, image: current.image ?? changes.image ?? null } : { [field]: value };
			const updated = { ...current, ...fields };
			draftRef.current = updated;
			setDraft(updated);
		}
		return saved;
	};

	const commitEnabled = (field: GreetingToggleField, value: boolean): Promise<GreetingPair> =>
		enqueue(() => writeToggle(field, value));

	const save = (): Promise<GreetingPair | null> => {
		if (!draftRef.current) return Promise.resolve(null);
		return withPending(markSaving, () =>
			enqueue(async () => {
				const current = draftRef.current;
				if (!current) return null;
				const saved = await patchGreeting(guildUrl, { [kind]: current }, redirectToLogin);
				latestPairRef.current = saved;
				const next = saved[kind] ?? DEFAULT_GREETINGS[kind];
				touchedRef.current = false;
				draftRef.current = next;
				setDraft(next);
				await mutate(saved, { revalidate: false });
				return saved;
			}),
		);
	};

	const { testPending, testResults, startTest } = useGreetingTest(guildId, guildUrl, redirectToLogin);
	const saved = pair?.[kind] ?? DEFAULT_GREETINGS[kind];

	return {
		pair,
		saved,
		draft,
		dirty: draft !== null && !sameGreetingConfig(draft, saved),
		ready: pair !== undefined && draft !== null,
		error: error ? toError(error, "인사 설정을 불러오지 못했어요.") : null,
		isLoading,
		saving,
		save,
		patch,
		previewField,
		commitEnabled,
		testPending: testPending(kind),
		testResult: testResults[kind],
		startTest: () => startTest(kind),
		reload: () => {
			void mutate();
		},
	};
}
