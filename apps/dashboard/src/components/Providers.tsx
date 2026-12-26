"use client";

import { SessionProvider } from "next-auth/react";
import { ThemeProvider } from "next-themes";
import { ProgressProvider } from "@bprogress/next/app";
import { domAnimation, LazyMotion, MotionConfig } from "framer-motion";
import { SWRConfig } from "swr";

import { ThemeColorSync } from "@/components/theme-color-sync";
import { Toaster } from "@/components/ui/toast";
import { createApiFetcher } from "@/lib/swr";

const defaultFetcher = createApiFetcher<unknown>("요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.");

export function Providers({ children }: { children: React.ReactNode }) {
	return (
		<SWRConfig value={{ fetcher: defaultFetcher, revalidateOnFocus: false, dedupingInterval: 5000, errorRetryCount: 3 }}>
			<ThemeProvider attribute="class" defaultTheme="system" enableSystem>
				<ThemeColorSync />
				<LazyMotion features={domAnimation}>
					<MotionConfig reducedMotion="user">
						<ProgressProvider height="3px" color="var(--primary-control)" options={{ showSpinner: false }} shallowRouting>
							<SessionProvider>{children}</SessionProvider>
						</ProgressProvider>
						{/* 토스트는 앱에 단 하나 — 페이지별 Provider는 금지 (두 번 렌더·매니저 분열 방지) */}
						<Toaster />
					</MotionConfig>
				</LazyMotion>
			</ThemeProvider>
		</SWRConfig>
	);
}
