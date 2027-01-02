"use client";

import { useEffect, useRef, useState } from "react";
import { useTheme } from "next-themes";
import { type VerifyPage, verifyPageText } from "@sirubot/utils/security";

import { Button } from "@/components/ui/button";
import { TURNSTILE_ACTION } from "@/lib/turnstile";

import { AfterBurst, SuccessBurst } from "./success-burst";
import { accentStyle, BackToServer, NOT_ME_LABEL, VERIFY_DEFAULT_ACCENT, type VerifyAccount, VerifyMemberRow, VerifyTexts } from "./verify-card";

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
			"error-callback": () => boolean;
		},
	) => string | undefined;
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

const LOAD_ERROR = "확인 창을 불러오지 못했어요. 광고 차단을 끄거나 잠시 후 이 페이지를 다시 열어 주세요.";

type Step = "account" | "notMe" | "check" | "sending" | "failed" | "done";

/** Resolves with what went wrong, or null when the role was given. */
const sendAnswer = (token: string, response: string): Promise<string | null> =>
	fetch(`/api/verify/${token}`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ response }),
	}).then(
		async (res) => (res.ok ? null : (((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? "확인하지 못했어요. 다시 한번 해 주세요.")),
		() => "인터넷 연결을 확인하고 다시 시도해 주세요.",
	);

export function VerifyClient({ token, siteKey, page, guildId, guildName, account }: { token: string; siteKey: string; page: VerifyPage; guildId: string; guildName: string; account: VerifyAccount | null }) {
	const [step, setStep] = useState<Step>("account");
	const [error, setError] = useState<string | null>(null);
	const text = (field: Parameters<typeof verifyPageText>[1]) => verifyPageText(page, field, guildName);

	// Fetched early so the check shows at once after the button. A failure is reported when the check opens.
	useEffect(() => void loadTurnstile().catch(() => undefined), []);

	const fail = (reason: string) => {
		setError(reason);
		setStep("failed");
	};
	const submit = async (response: string) => {
		setStep("sending");
		const failure = await sendAnswer(token, response);
		if (failure === null) setStep("done");
		else fail(failure);
	};

	switch (step) {
		case "notMe":
			return account && <NotMe account={account} onBack={() => setStep("account")} />;
		case "check":
		case "sending":
			return (
				<div role="status" className="flex w-full flex-col items-center gap-5">
					<VerifyTexts
						title="사람인지 확인하고 있어요"
						description={step === "sending" ? "확인했어요. 역할을 받는 중이에요." : "네모 칸이 나오면 눌러 주세요."}
					/>
					<CheckWindow siteKey={siteKey} onAnswer={(response) => void submit(response)} onError={() => fail(LOAD_ERROR)} />
				</div>
			);
		case "failed":
			return (
				<>
					<div role="alert">
						<VerifyTexts title="인증하지 못했어요" description={error ?? ""} />
					</div>
					<Button size="lg" className="min-h-11 w-full" style={accentStyle(page)} onClick={() => setStep("check")}>
						다시 하기
					</Button>
				</>
			);
		case "done":
			return (
				<>
					<div role="status" className="flex flex-col items-center gap-4">
						<SuccessBurst accent={page.accentColor ?? VERIFY_DEFAULT_ACCENT} />
						<AfterBurst order={0}>
							<VerifyTexts title={text("doneTitle")} description={text("doneDescription")} />
						</AfterBurst>
					</div>
					<AfterBurst order={1} className="w-full">
						<BackToServer guildId={guildId} page={page} />
					</AfterBurst>
					<AfterBurst order={2}>
						<AutoClose />
					</AfterBurst>
				</>
			);
		case "account":
			return (
				<>
					<VerifyTexts title={text("title")} description={text("description")} />
					{account && (
						<VerifyMemberRow
							account={account}
							action={
								<Button variant="ghost" size="sm" className="text-xs text-muted-foreground pointer-coarse:min-h-11" onClick={() => setStep("notMe")}>
									{NOT_ME_LABEL}
								</Button>
							}
						/>
					)}
					<Button size="lg" className="min-h-11 w-full" style={accentStyle(page)} onClick={() => setStep("check")}>
						{text("button")}
					</Button>
				</>
			);
	}
}

const CLOSE_AFTER_MS = 10_000;
/** A closed page never gets here, so being here means that the browser refused. */
const REFUSED_AFTER_MS = 500;

/** Browsers let a page close itself only when it is the first one in its tab, as links from Discord usually are. */
function AutoClose() {
	const [left, setLeft] = useState(CLOSE_AFTER_MS / 1000);
	const [state, setState] = useState<"counting" | "stopped" | "refused">("counting");

	useEffect(() => {
		if (state !== "counting") return;
		const closesAt = Date.now() + CLOSE_AFTER_MS;
		let refused: ReturnType<typeof setTimeout> | undefined;
		const timer = setInterval(() => {
			const seconds = Math.max(0, Math.ceil((closesAt - Date.now()) / 1000));
			setLeft(seconds);
			if (seconds > 0) return;
			clearInterval(timer);
			window.close();
			refused = setTimeout(() => setState("refused"), REFUSED_AFTER_MS);
		}, 250);
		return () => {
			clearInterval(timer);
			clearTimeout(refused);
		};
	}, [state]);

	if (state === "stopped") return null;
	if (state === "refused") return <p className="text-xs text-muted-foreground">이제 이 창을 닫아도 돼요.</p>;
	return (
		<p className="flex items-center gap-1 text-xs text-muted-foreground">
			<span className="tabular-nums">{left}초 뒤에 이 창이 닫혀요.</span>
			<Button variant="link" size="xs" className="pointer-coarse:min-h-11" onClick={() => setState("stopped")}>
				닫지 않기
			</Button>
		</p>
	);
}

/** Answers once: Cloudflare accepts each answer a single time, and the window may pass again by itself. */
function CheckWindow({ siteKey, onAnswer, onError }: { siteKey: string; onAnswer: (response: string) => void; onError: () => void }) {
	const { resolvedTheme } = useTheme();
	const boxRef = useRef<HTMLDivElement>(null);
	const answeredRef = useRef(false);
	const handlersRef = useRef({ onAnswer, onError });
	useEffect(() => {
		handlersRef.current = { onAnswer, onError };
	});

	useEffect(() => {
		let gone = false;
		let widget: string | undefined;
		const giveUp = () => !gone && !answeredRef.current && handlersRef.current.onError();
		loadTurnstile().then((api) => {
			if (gone || !boxRef.current) return;
			widget = api.render(boxRef.current, {
				sitekey: siteKey,
				action: TURNSTILE_ACTION,
				theme: resolvedTheme === "light" ? "light" : "dark",
				language: "ko",
				callback: (response) => {
					if (gone || answeredRef.current) return;
					answeredRef.current = true;
					handlersRef.current.onAnswer(response);
				},
				"error-callback": () => {
					giveUp();
					return true;
				},
			});
		}, giveUp);
		return () => {
			gone = true;
			if (widget) window.turnstile?.remove(widget);
		};
	}, [siteKey, resolvedTheme]);

	return <div ref={boxRef} className="flex min-h-[65px] w-full justify-center" />;
}

function NotMe({ account, onBack }: { account: VerifyAccount; onBack: () => void }) {
	return (
		<div role="status" className="flex w-full flex-col items-center gap-5">
			<VerifyTexts
				title="다른 계정의 링크예요"
				description={`여기서 인증하면 ${account.handle ? `@${account.handle}` : account.name} 계정이 서버에 들어가요. 내 계정으로 인증하려면 디스코드에서 계정을 바꾸고 인증 버튼을 다시 눌러 주세요.`}
			/>
			<p className="w-full rounded-control bg-surface-2 px-4 py-3 text-left text-sm break-keep text-pretty text-muted-foreground">누가 대신 눌러 달라고 보낸 링크라면 인증하지 말고 이 페이지를 닫아 주세요.</p>
			<Button variant="secondary" size="lg" className="min-h-11 w-full" onClick={onBack}>
				내 계정이 맞아요
			</Button>
		</div>
	);
}
