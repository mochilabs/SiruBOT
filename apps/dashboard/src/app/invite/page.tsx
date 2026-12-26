"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { signIn, useSession } from "next-auth/react";
import { sanitizeIntents } from "@sirubot/utils/onboarding";
import { Home } from "lucide-react";

import { ArrowCtaIcon, InviteCtaIcon } from "@/components/home/cta-icons";
import Loader from "@/components/loader";
import { Swap } from "@/components/motion/primitives";
import { StatusScreen, statusSecondaryActionClass } from "@/components/status-screen";
import { buttonVariants } from "@/components/ui/button";
import { inviteCompletePath, inviteSignInParams, prepareInvite } from "@/lib/invite-popup";
import { cn } from "@/lib/utils";

function InviteContent() {
	const intentsParam = useSearchParams().get("for");
	const { status } = useSession();
	const [inviteUrl, setInviteUrl] = useState<string | null>(null);
	const [count, setCount] = useState(5);
	const ready = status !== "loading";
	const needsSignIn = status === "unauthenticated";

	useEffect(() => {
		if (status === "authenticated") setInviteUrl(prepareInvite({ intents: sanitizeIntents(intentsParam ?? "") }).url);
	}, [intentsParam, status]);

	const startInvite = useCallback(() => {
		if (needsSignIn) {
			const intents = sanitizeIntents(intentsParam ?? "");
			void signIn("discord", { redirectTo: inviteCompletePath(intents) }, inviteSignInParams());
		} else if (inviteUrl) {
			window.location.href = inviteUrl;
		}
	}, [needsSignIn, intentsParam, inviteUrl]);

	useEffect(() => {
		if (!ready || (!needsSignIn && !inviteUrl)) return;
		if (count <= 0) {
			startInvite();
			return;
		}

		const timer = setInterval(() => {
			setCount((prev) => prev - 1);
		}, 1000);

		return () => clearInterval(timer);
	}, [count, ready, needsSignIn, inviteUrl, startInvite]);

	return (
		<StatusScreen
			title="시루봇 초대"
			description="시루를 초대하면 음악 신청과 대기열 관리, 웹 플레이어로 서버의 재생을 이어갈 수 있어요."
			meta={
				<div className="inline-flex min-w-[200px] items-center justify-center gap-2 rounded-control bg-surface-1 px-3 py-1 text-xs font-bold tabular-nums text-muted-foreground">
					<Loader size="xs" iconOnly />
					<span>
						<Swap swapKey={count}>{count}</Swap>초 뒤에 자동으로 이동해요</span>
				</div>
			}
			actions={
				<>
					<button
						type="button"
						onClick={startInvite}
						disabled={!ready}
						className={cn(buttonVariants({ variant: "cta" }), "group/cta h-11 gap-2.5 px-8 text-base font-bold")}
					>
						<InviteCtaIcon size={20} />
						지금 초대하기
						<ArrowCtaIcon size={16} />
					</button>
					<Link href="/" className={statusSecondaryActionClass}>
						<Home className="h-4 w-4" />
						홈으로 가기
					</Link>
				</>
			}
		/>
	);
}

export default function InvitePage() {
	return (
		<Suspense>
			<InviteContent />
		</Suspense>
	);
}
