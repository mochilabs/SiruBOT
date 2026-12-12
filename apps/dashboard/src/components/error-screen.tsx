"use client";

import Link from "next/link";
import { Home } from "lucide-react";

import { ErrorRoom } from "@/components/error-room";
import { RetryCtaIcon } from "@/components/home/cta-icons";
import { StatusScreen, statusSecondaryActionClass } from "@/components/status-screen";
import { Button } from "@/components/ui/button";

const HANGUL = /[가-힣]/;
const FALLBACK_MESSAGE = "잠시 후 다시 시도해 주세요. 계속되면 새로고침해 주세요.";

// Server errors arrive as raw library text in dev and a generic English line in production; show only our own Korean copy.
export function userFacingErrorMessage(error: Error | null | undefined): string {
	const message = error?.message?.trim();
	return message && HANGUL.test(message) ? message : FALLBACK_MESSAGE;
}

interface ErrorScreenProps {
	title: string;
	message: string;
	onRetry: () => void;
}

export function ErrorScreen({ title, message, onRetry }: ErrorScreenProps) {
	return (
		<StatusScreen
			title={title}
			description={message}
			illustration={<ErrorRoom className="block h-auto w-full" />}
			actions={
				<>
					<Button variant="cta" onClick={onRetry} className="group/cta h-11 gap-2.5 px-8 text-base font-bold">
						<RetryCtaIcon />
						다시 시도하기
					</Button>
					<Link href="/" className={statusSecondaryActionClass}>
						<Home className="h-4 w-4" aria-hidden />
						홈으로 가기
					</Link>
				</>
			}
		/>
	);
}
