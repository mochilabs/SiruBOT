import type { Metadata, Viewport } from "next";
import { Black_Han_Sans } from "next/font/google";
import localFont from "next/font/local";

import { Footer } from "@/components/footer";
import { Navbar } from "@/components/navbar";
import { GlobalCommandPalette } from "@/components/overlay/global-command-palette";
import { MiniPlayer } from "@/components/player/mini-player";
import { Providers } from "@/components/Providers";
import { ScrollToTop } from "@/components/scroll-to-top";
import { SiteChrome } from "@/components/site-chrome";
import { SIRU_ASSETS } from "@/lib/brand-assets";
import { OG_IMAGES, SITE_DESCRIPTION, SITE_TITLE, socialMetadata } from "@/lib/site-metadata";

import "./globals.css";

export const viewport: Viewport = {
	themeColor: "#1a191b",
	viewportFit: "cover"
}

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"),
  title: {
    default: SITE_TITLE,
    template: "%s | 시루봇",
  },
  description: SITE_DESCRIPTION,
  applicationName: "시루봇",
  alternates: { canonical: "./" },
  keywords: ["시루봇", "Discord 음악봇", "Discord 음악 봇", "Discord 봇", "AI 채팅", "서버 관리"],
  ...socialMetadata({
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    path: "/",
    image: OG_IMAGES.home,
  }),
  robots: {
    index: true,
    follow: true,
  },
  icons: {
    icon: SIRU_ASSETS.peeking,
  }
};

const pretendard = localFont({
	src: "../../public/PretendardVariable.woff2",
	display: "swap",
	weight: "45 920",
	variable: "--font-pretendard",
});

// woff2 5.3MB; next/font가 unicode-range를 지원하지 않아 preload 비활성화
const pretendardJP = localFont({
	src: "../../public/PretendardJPVariable.woff2",
	display: "swap",
	weight: "45 920",
	variable: "--font-pretendard-jp",
	preload: false,
});

const blackHanSans = Black_Han_Sans({
	weight: "400",
	subsets: ["latin"],
	display: "swap",
	variable: "--font-black-han-sans",
});

export default function RootLayout({
	children,
}: Readonly<{
	children: React.ReactNode;
}>) {
	return (
		<html lang="ko" data-scroll-behavior="smooth" className={`${pretendard.variable} ${pretendardJP.variable} ${blackHanSans.variable}`} suppressHydrationWarning>
			<body>
				<Providers>
				<div className="min-h-svh flex flex-col relative overflow-x-clip">
					<SiteChrome>
						<Navbar />
					</SiteChrome>
						<div className="flex-1 relative z-10">
							{children}
						</div>
						<SiteChrome>
							<Footer />
							<ScrollToTop />
							<GlobalCommandPalette />
							<MiniPlayer />
						</SiteChrome>
					</div>
				</Providers>
			</body>
		</html>
	);
}

