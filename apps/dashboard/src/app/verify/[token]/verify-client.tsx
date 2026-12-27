"use client";

import { useEffect, useRef, useState } from "react";
import { useTheme } from "next-themes";
import { type VerifyPage, verifyPageText } from "@sirubot/utils/security";
import { CircleCheck } from "lucide-react";

import { Button } from "@/components/ui/button";
import { TURNSTILE_ACTION } from "@/lib/turnstile";

import { accentStyle, VerifyTexts } from "./verify-card";

const SCRIPT_URL = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

interface TurnstileApi {
	render: (
		container: HTMLElement,
		options: {
			sitekey: string;
			action: string;
			theme: "light" | "dark";
			language: string;
			callback: (token: string) => void;
			"expired-callback": () => void;
			"error-callback": () => boolean;
		},
	) => string | undefined;
	reset: (widgetId?: string) => void;
	remove: (widgetId?: string) => void;
}

declare global {
	interface Window {
		turnstile?: TurnstileApi;
	}
}

let loading: Promise<TurnstileApi> | null = null;

function loadTurnstile(): Promise<TurnstileApi> {
	loading ??= new Promise<TurnstileApi>((resolve, reject) => {
		if (window.turnstile) return resolve(window.turnstile);
		const script = document.createElement("script");
		script.src = SCRIPT_URL;
		script.async = true;
		script.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error("turnstile missing")));
		script.onerror = () => {
			loading = null;
			script.remove();
			reject(new Error("turnstile blocked"));
		};
		document.head.append(script);
	});
	return loading;
}

const LOAD_ERROR = "확인 창을 불러오지 못했어요. 광고 차단을 끄거나 잠시 뒤에 이 페이지를 다시 열어 주세요.";

export function VerifyClient({ token, siteKey, page, guildName }: { token: string; siteKey: string; page: VerifyPage; guildName: string }) {
	const { resolvedTheme } = useTheme();
	const boxRef = useRef<HTMLDivElement>(null);
	const widgetRef = useRef<string | undefined>(undefined);
	const [response, setResponse] = useState<string | null>(null);
	const [state, setState] = useState<"waiting" | "sending" | "done">("waiting");
	const [error, setError] = useState<string | null>(null);
	const text = (field: Parameters<typeof verifyPageText>[1]) => verifyPageText(page, field, guildName);

	useEffect(() => {
		let gone = false;
		loadTurnstile().then(
			(api) => {
				if (gone || !boxRef.current) return;
				widgetRef.current = api.render(boxRef.current, {
					sitekey: siteKey,
					action: TURNSTILE_ACTION,
					theme: resolvedTheme === "light" ? "light" : "dark",
					language: "ko",
					callback: (value) => {
						setResponse(value);
						// The check often passes again by itself after a failed press; that must not wipe the reason.
						setError((shown) => (shown === LOAD_ERROR ? null : shown));
					},
					"expired-callback": () => setResponse(null),
					"error-callback": () => {
						setResponse(null);
						setError(LOAD_ERROR);
						return true;
					},
				});
			},
			() => !gone && setError(LOAD_ERROR),
		);
		return () => {
			gone = true;
			if (widgetRef.current) window.turnstile?.remove(widgetRef.current);
			widgetRef.current = undefined;
			setResponse(null);
		};
	}, [siteKey, resolvedTheme]);

	const submit = async () => {
		if (!response) return;
		setState("sending");
		setError(null);
		const failure = await fetch(`/api/verify/${token}`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ response }),
		}).then(
			async (res) => (res.ok ? null : (((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? "확인하지 못했어요. 다시 한번 해 주세요.")),
			() => "인터넷 연결을 확인하고 다시 눌러 주세요.",
		);
		if (failure === null) return setState("done");
		setState("waiting");
		setError(failure);
		// Cloudflare accepts each answer once.
		setResponse(null);
		if (widgetRef.current) window.turnstile?.reset(widgetRef.current);
	};

	if (state === "done") {
		return (
			<div role="status" className="flex flex-col items-center gap-3">
				<CircleCheck size={40} aria-hidden className="text-success" />
				<VerifyTexts title={text("doneTitle")} description={text("doneDescription")} />
			</div>
		);
	}

	return (
		<>
			<VerifyTexts title={text("title")} description={text("description")} />
			<div ref={boxRef} className="flex min-h-[65px] w-full justify-center" />
			{error && (
				<p role="alert" className="text-sm font-medium text-destructive">
					{error}
				</p>
			)}
			<Button size="lg" className="min-h-11 w-full" style={accentStyle(page)} loading={state === "sending"} disabled={!response || state === "sending"} onClick={() => void submit()}>
				{text("button")}
			</Button>
		</>
	);
}
