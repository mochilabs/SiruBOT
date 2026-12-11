"use client";

import { SessionProvider } from "next-auth/react";
import { ThemeProvider } from "next-themes";
import { domAnimation, LazyMotion, MotionConfig } from "framer-motion";
import { SWRConfig } from "swr";

import { ThemeColorSync } from "@/components/theme-color-sync";
import { Toaster } from "@/components/ui/toast";
import { createApiFetcher } from "@/lib/swr";

const defaultFetcher = createApiFetcher<unknown>("요청을 처리하지 못했어요.");

export function Providers({ children }: { children: React.ReactNode }) {
	return (
		<SWRConfig value={{ fetcher: defaultFetcher, revalidateOnFocus: false, dedupingInterval: 5000, errorRetryCount: 3 }}>
			<ThemeProvider attribute="class" defaultTheme="dark" enableSystem={false}>
				<ThemeColorSync />
				<LazyMotion features={domAnimation}>
					<MotionConfig reducedMotion="user">
						<SessionProvider>{children}</SessionProvider>
						{/* 토스트는 앱에 단 하나 — 페이지별 Provider는 금지 (두 번 렌더·매니저 분열 방지) */}
						<Toaster />
					</MotionConfig>
				</LazyMotion>
			</ThemeProvider>
		</SWRConfig>
	);
}
