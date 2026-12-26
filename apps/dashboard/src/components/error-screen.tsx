"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import * as Sentry from "@sentry/nextjs";
import { createErrorCode, ERROR_CODE_TAG, formatErrorTime } from "@sirubot/utils/errorCode";
import { Home, MessageCircle, Signal } from "lucide-react";

import { RetryCtaIcon } from "@/components/home/cta-icons";
import { CopyCheckIcon } from "@/components/motion/ui-icons";
import { statusButtonClass, StatusPage, StatusRowBody, statusRowClass } from "@/components/status-page";
import { Button, buttonVariants } from "@/components/ui/button";
import { CTA_HOVER } from "@/components/ui/button-variants";
import { cn } from "@/lib/utils";

const HANGUL = /[가-힣]/;
const FALLBACK_MESSAGE = "잠깐 문제가 생겼어요. 다시 시도해도 안 되면 아래 오류 코드를 캡처해서 알려 주세요.";
const COPIED_MS = 1500;
const SUPPORT_SERVER = process.env.NEXT_PUBLIC_SUPPORT_SERVER;

// Server errors arrive as raw library text in dev and a generic English line in production; show only our own Korean copy.
export function userFacingErrorMessage(error: unknown): string {
	const message = error instanceof Error ? error.message.trim() : "";
	return message && HANGUL.test(message) ? message : FALLBACK_MESSAGE;
}

function errorDigest(error: unknown): string | undefined {
	if (typeof error !== "object" || error === null || !("digest" in error)) return undefined;
	return typeof error.digest === "string" ? error.digest : undefined;
}

interface ErrorReport {
	code: string;
	time: string;
}

const subscribeNothing = () => () => undefined;

// The code and time are made in the browser; rendering them only after hydration keeps the shown code equal to the one sent to Sentry.
function useIsClient() {
	return useSyncExternalStore(
		subscribeNothing,
		() => true,
		() => false,
	);
}

// Server errors already reached Sentry through onRequestError, tagged with their digest; only client errors are sent here.
function useErrorReport(error: unknown): ErrorReport {
	const [report] = useState<ErrorReport>(() => ({ code: errorDigest(error) ?? createErrorCode(), time: formatErrorTime(new Date()) }));
	const sent = useRef(false);

	useEffect(() => {
		if (sent.current || errorDigest(error)) return;
		sent.current = true;
		Sentry.captureException(error, { tags: { [ERROR_CODE_TAG]: report.code } });
	}, [error, report.code]);

	return report;
}

// Big enough to read in a phone screenshot; one tap copies both lines for a support message.
function ErrorStamp({ code, time }: ErrorReport) {
	const [copied, setCopied] = useState(false);

	const copy = async () => {
		const done = await navigator.clipboard?.writeText(`오류 코드 ${code}\n${time}`).then(
			() => true,
			() => false,
		);
		if (!done) return;
		setCopied(true);
		window.setTimeout(() => setCopied(false), COPIED_MS);
	};

	return (
		<button
			type="button"
			onClick={copy}
			className="group flex items-center gap-3 self-start rounded-control bg-surface-2 py-2.5 pl-3.5 pr-3 text-left transition-[background-color,scale] duration-fast hover:bg-surface-3 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
		>
			<span className="min-w-0 tabular-nums">
				<span className="flex items-baseline gap-1.5 text-sm">
					<span className="font-medium text-muted-foreground">오류 코드</span>
					<span className="font-semibold tracking-[0.06em] text-foreground">{code}</span>
				</span>
				<span className="block text-xs text-muted-foreground">{time}</span>
			</span>
			<span aria-hidden className="text-muted-foreground transition-colors duration-fast group-hover:text-foreground">
				<CopyCheckIcon copied={copied} className={cn("transition-colors duration-fast", copied && "text-success")} />
			</span>
			<span className="sr-only" aria-live="polite">
				{copied ? "오류 코드를 복사했어요" : "눌러서 복사"}
			</span>
		</button>
	);
}

interface ErrorScreenProps {
	title: string;
	error: unknown;
	onRetry: () => void;
}

export function ErrorScreen({ title, error, onRetry }: ErrorScreenProps) {
	const report = useErrorReport(error);
	const isClient = useIsClient();

	return (
		<StatusPage
			code="500"
			title={title}
			lead={userFacingErrorMessage(error)}
			detail={isClient ? <ErrorStamp {...report} /> : <div aria-hidden className="h-15" />}
			actions={
				<>
					<Button variant="cta" size="xl" onClick={onRetry} className={statusButtonClass}>
						<RetryCtaIcon />
						다시 시도
					</Button>
					<Link href="/" className={cn(buttonVariants({ variant: "secondary", size: "xl" }), CTA_HOVER, statusButtonClass)}>
						<Home size={18} aria-hidden />
						홈으로 가기
					</Link>
				</>
			}
			links={
				<>
					<li>
						<Link href="/shards" className={statusRowClass}>
							<StatusRowBody icon={<Signal size={16} />} title="서비스 상태" detail="봇과 서버가 잘 돌고 있는지 봐요" />
						</Link>
					</li>
					{SUPPORT_SERVER && (
						<li>
							<a href={SUPPORT_SERVER} target="_blank" rel="noopener noreferrer" className={statusRowClass}>
								<StatusRowBody icon={<MessageCircle size={16} />} title="공식 Discord에 알리기" detail="오류 코드 캡처를 같이 보내 주세요" />
							</a>
						</li>
					)}
				</>
			}
		/>
	);
}
