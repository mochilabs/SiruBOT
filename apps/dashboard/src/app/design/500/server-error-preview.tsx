"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, Copy, Home, Signal } from "lucide-react";

import { ErrorRoom } from "@/components/error-room";
import { ErrorScreen } from "@/components/error-screen";
import { RetryCtaIcon } from "@/components/home/cta-icons";
import { statusSecondaryActionClass } from "@/components/status-screen";
import { Button } from "@/components/ui/button";

import { CenteredStatus } from "../_status/centered-status";
import { VariantBar } from "../_status/variant-bar";

type Variant = "current" | "center";

const VARIANTS = [
	{ value: "current", label: "지금" },
	{ value: "center", label: "가운데" },
] as const;

const TITLE = "페이지를 불러오지 못했어요";
const MESSAGE = "화면을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.";
const SAMPLE_DIGEST = "4f2a9c1e";

function ErrorCode({ digest }: { digest: string }) {
	const [copied, setCopied] = useState(false);

	const copy = async () => {
		await navigator.clipboard?.writeText(digest).catch(() => undefined);
		setCopied(true);
		window.setTimeout(() => setCopied(false), 1500);
	};

	return (
		<div className="flex w-full flex-col items-center gap-3 border-t border-border-subtle pt-6 text-xs text-muted-foreground">
			<button
				type="button"
				onClick={copy}
				className="flex min-h-10 items-center gap-2 rounded-control bg-surface-2 px-3.5 font-mono text-foreground transition-colors duration-fast hover:bg-surface-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11"
			>
				오류 코드 {digest}
				{copied ? <Check size={14} className="text-success" aria-hidden /> : <Copy size={14} className="text-muted-foreground" aria-hidden />}
				<span className="sr-only" aria-live="polite">
					{copied ? "복사했어요" : ""}
				</span>
			</button>
			<p className="break-keep">계속되면 이 코드를 운영자에게 알려 주세요.</p>
		</div>
	);
}

function CenterServerError() {
	return (
		<CenteredStatus
			title={TITLE}
			description={MESSAGE}
			visual={<ErrorRoom className="block h-auto w-full max-w-sm" />}
			actions={
				<>
					<Button variant="cta" className="group/cta h-11 w-full gap-2.5 px-8 text-base font-bold sm:w-auto">
						<RetryCtaIcon />
						다시 시도
					</Button>
					<Link href="/" className={statusSecondaryActionClass}>
						<Home className="h-4 w-4" aria-hidden />
						홈으로 가기
					</Link>
					<Link href="/shards" className={statusSecondaryActionClass}>
						<Signal className="h-4 w-4" aria-hidden />
						서비스 상태
					</Link>
				</>
			}
			footer={<ErrorCode digest={SAMPLE_DIGEST} />}
		/>
	);
}

export function ServerErrorPreview() {
	const [variant, setVariant] = useState<Variant>("center");

	return (
		<>
			{variant === "current" ? <ErrorScreen title={TITLE} message={MESSAGE} onRetry={() => undefined} /> : <CenterServerError />}
			<VariantBar label="500 시안" value={variant} options={VARIANTS} onChange={setVariant} />
		</>
	);
}
