import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronLeft } from "lucide-react";

import { DiscordMark } from "@/components/discord-mark";
import { LOGIN_LEAD, LOGIN_PRIVACY, LOGIN_TITLE, LoginBenefits, MutedLoginBento } from "@/components/login/login-showcase";
import { Button } from "@/components/ui/button";
import { auth, signIn } from "@/lib/auth";
import { getSessionTokenState } from "@/lib/session-token";

import { sanitizeCallbackUrl } from "./sanitize-callback-url";

interface LoginPageProps {
	searchParams: Promise<{ callbackUrl?: string }>;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
	const [{ callbackUrl }, headerList] = await Promise.all([searchParams, headers()]);
	const requestHost = headerList.get("x-forwarded-host")?.split(",")[0]?.trim() || headerList.get("host");
	const redirectTarget = sanitizeCallbackUrl(callbackUrl, requestHost);

	// 토큰 없는 좀비 세션을 리다이렉트하면 /login 무한 루프에 빠지므로 유효 토큰 확인 필수
	const session = await auth();
	const token = await getSessionTokenState();
	const hasUsableToken =
		!!token.accessToken &&
		(token.expiresAt === null || token.expiresAt > Date.now() + 60 * 1000);

	if (session?.user?.id && hasUsableToken) {
		redirect(redirectTarget);
	}

	return (
		<main className="mx-auto grid min-h-[calc(100svh-var(--navbar-h))] w-full max-w-7xl items-center gap-10 px-4 py-12 sm:px-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-16 lg:px-8">
			<div className="mx-auto flex w-full max-w-md flex-col gap-7 lg:mx-0">
				<div className="space-y-4">
					<h1 className="break-keep text-4xl font-bold tracking-[-0.02em] text-foreground sm:text-5xl">{LOGIN_TITLE}</h1>
					<p className="break-keep text-base font-medium leading-relaxed text-muted-foreground sm:text-lg">{LOGIN_LEAD}</p>
				</div>

				<div className="flex flex-col gap-3">
					<form
						action={async () => {
							"use server";
							await signIn("discord", { redirectTo: redirectTarget });
						}}
						className="w-full"
					>
						<Button
							type="submit"
							variant="cta"
							className="h-12 w-full gap-2.5 bg-discord-primary px-8 text-base font-bold text-white hover:bg-discord-primary/90"
						>
							<DiscordMark className="h-5 w-5" />
							Discord로 계속하기</Button>
					</form>
					<p className="break-keep text-xs text-muted-foreground">{LOGIN_PRIVACY}</p>
				</div>

				<LoginBenefits />

				<Link
					href="/"
					className="group flex min-h-11 items-center gap-1.5 self-start text-sm font-medium text-muted-foreground transition-colors duration-fast hover:text-foreground"
				>
					<ChevronLeft className="h-4 w-4 transition-transform duration-fast group-hover:-translate-x-0.5" aria-hidden />
					홈으로 돌아가기
				</Link>
			</div>

			<div className="hidden lg:block" aria-hidden inert>
				<MutedLoginBento />
			</div>
		</main>
	);
}
