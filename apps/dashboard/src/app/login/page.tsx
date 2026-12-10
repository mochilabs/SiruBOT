import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronLeft } from "lucide-react";

import { HeroDashboardStage } from "@/components/home/hero-stage-dashboard";
import { HomeTracksProvider } from "@/components/home/home-tracks-context";
import { Button } from "@/components/ui/button";
import { auth, signIn } from "@/lib/auth";
import { getHomeTopTracks } from "@/lib/home-top-tracks";
import { getSessionTokenState } from "@/lib/session-token";

interface LoginPageProps {
	searchParams: Promise<{ callbackUrl?: string }>;
}

/** 오픈 리다이렉트 방지 및 동일 오리진 절대 URL을 상대 경로로 정규화 */
function sanitizeCallbackUrl(raw: string | undefined, requestHost: string | null): string {
	if (!raw) return "/servers";
	// Browsers treat backslashes as slashes for http(s) URLs, so "/\evil.com" would leave the site.
	if (raw.startsWith("/") && !raw.startsWith("//") && !raw.includes("\\") && !/[\u0000-\u001f\u007f]/.test(raw)) return raw;
	if (requestHost) {
		try {
			const parsed = new URL(raw);
			if (parsed.host === requestHost) {
				return `${parsed.pathname}${parsed.search}${parsed.hash}` || "/servers";
			}
		} catch {
		}
	}
	return "/servers";
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
	const [{ callbackUrl }, headerList] = await Promise.all([searchParams, headers()]);
	const requestHost = headerList.get("x-forwarded-host") ?? headerList.get("host");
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

	const tracks = await getHomeTopTracks();

	return (
		<main className="mx-auto grid min-h-[calc(100svh-var(--navbar-h))] w-full max-w-7xl items-center gap-10 px-4 py-12 sm:px-6 lg:grid-cols-2 lg:gap-16 lg:px-8">
			<div className="flex flex-col items-start gap-8">
				<div className="space-y-4">
					<h1 className="break-keep text-4xl font-bold tracking-[-0.02em] text-foreground sm:text-5xl">로그인하고 서버를 관리해요</h1>
					<p className="max-w-md break-keep text-base font-medium leading-relaxed text-muted-foreground sm:text-lg">
						Discord 계정으로 로그인하면 플레이리스트, 서버 설정, 음악 컨트롤러를 이어서 쓸 수 있어요.
					</p>
				</div>

				<div className="flex w-full max-w-sm flex-col items-start gap-4">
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
							<svg viewBox="0 0 24 24" fill="currentColor" className="h-5 w-5" aria-hidden>
								<path d="M20.317 4.37a19.79 19.79 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.3 12.3 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.84 19.84 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.06.06 0 0 0-.031-.03ZM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418Zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418Z" />
							</svg>
							디스코드로 계속하기
						</Button>
					</form>

					<Link
						href="/"
						className="group flex items-center gap-1.5 text-sm font-medium text-muted-foreground transition-colors duration-fast hover:text-foreground"
					>
						<ChevronLeft className="h-4 w-4 transition-transform duration-fast group-hover:-translate-x-0.5" aria-hidden />
						홈으로 돌아가기
					</Link>
				</div>
			</div>

			<div className="hidden h-[30rem] overflow-hidden rounded-card ring-1 ring-border-subtle lg:block" aria-hidden inert>
				<HomeTracksProvider tracks={tracks}>
					<HeroDashboardStage />
				</HomeTracksProvider>
			</div>
		</main>
	);
}
