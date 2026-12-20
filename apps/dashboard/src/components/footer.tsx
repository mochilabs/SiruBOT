import Image from "next/image";
import Link from "next/link";

import { DiscordMark } from "@/components/discord-mark";
import { GitHubMark } from "@/components/github-mark";
import { InviteCtaIcon } from "@/components/home/cta-icons";
import { buttonVariants } from "@/components/ui/button-variants";
import { SIRU_ASSETS } from "@/lib/brand-assets";
import { cn } from "@/lib/utils";

const footerLink = "inline-flex min-h-7 items-center rounded-control-inner text-sm font-medium text-foreground transition-colors duration-fast hover:text-primary-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-sm:min-h-11";

interface FooterLink {
	label: string;
	href: string;
	internal: boolean;
}

const TOS_URL = process.env.NEXT_PUBLIC_TOS_URL;
const PRIVACY_URL = process.env.NEXT_PUBLIC_PRIVACY_POLICY_URL;
const SUPPORT_SERVER = process.env.NEXT_PUBLIC_SUPPORT_SERVER;
const GITHUB_URL = "https://github.com/mochiLabs/SiruBOT";

const linkGroups: Array<{ title: string; links: FooterLink[] }> = [
	{
		title: "시루봇",
		links: [
			{ label: "주요 기능", href: "/#features", internal: true },
			{ label: "차트", href: "/track", internal: true },
			{ label: "서비스 상태", href: "/shards", internal: true },
		],
	},
	{
		title: "대시보드",
		links: [
			{ label: "내 서버", href: "/servers", internal: true },
			{ label: "플레이리스트", href: "/playlists", internal: true },
			{ label: "프로필", href: "/profile", internal: true },
		],
	},
	{
		title: "도움",
		links: [
			...(SUPPORT_SERVER ? [{ label: "공식 Discord", href: SUPPORT_SERVER, internal: false }] : []),
			{ label: "GitHub", href: GITHUB_URL, internal: false },
			{ label: "만든 사람들", href: "/contributors", internal: true },
		],
	},
	{
		title: "정책",
		links: [
			{ label: "이용약관", href: TOS_URL || "/terms", internal: !TOS_URL },
			{ label: "개인정보처리방침", href: PRIVACY_URL || "/privacy", internal: !PRIVACY_URL },
			{ label: "라이선스", href: "/licenses", internal: true },
		],
	},
];

function FooterAnchor({ link }: { link: FooterLink }) {
	if (link.internal) {
		return (
			<Link href={link.href} className={footerLink}>
				{link.label}
			</Link>
		);
	}
	if (!link.href) return null;
	return (
		<a href={link.href} target="_blank" rel="noopener noreferrer" className={footerLink}>
			{link.label}
		</a>
	);
}

const socialLink = "flex size-9 items-center justify-center rounded-full bg-surface-2 text-muted-foreground transition-colors duration-fast hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:size-11";

function SocialLinks({ className }: { className?: string }) {
	return (
		<div className={cn("flex items-center gap-2", className)}>
			{SUPPORT_SERVER && (
				<a href={SUPPORT_SERVER} target="_blank" rel="noopener noreferrer" aria-label="공식 Discord" className={socialLink}>
					<DiscordMark className="size-4" />
				</a>
			)}
			<a href={GITHUB_URL} target="_blank" rel="noopener noreferrer" aria-label="GitHub" className={socialLink}>
				<GitHubMark className="size-4" />
			</a>
		</div>
	);
}

export function Footer() {
	return (
		<footer className="bg-surface-1 pb-(--bottom-chrome)">
			<div className="mx-auto w-full max-w-7xl px-(--page-margin) pt-7 pb-6 sm:pt-12 sm:pb-8">
				<div className="grid gap-6 sm:gap-10 lg:grid-cols-[minmax(0,1fr)_auto] lg:gap-16">
					<div className="flex items-center justify-between gap-3 sm:gap-6 lg:flex-col lg:items-start lg:justify-start lg:gap-5">
						<div className="sm:space-y-3">
							<Link href="/" className="flex w-fit min-h-11 items-center gap-2.5 rounded-control focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:gap-2.5">
								<span className="relative block size-11 overflow-hidden rounded-full sm:size-12">
									<Image src={SIRU_ASSETS.avatar} alt="" fill className="object-cover" sizes="48px" />
								</span>
								<span className="font-title translate-y-[0.1em] text-[1.75rem] font-normal tracking-[-0.02em] text-foreground sm:text-3xl">시루봇</span>
							</Link>
							<p className="hidden break-keep text-balance text-sm font-medium leading-relaxed text-muted-foreground sm:block lg:max-w-sm">
								음악 재생부터 AI 채팅, 서버 관리까지 하는 Discord 봇이에요.
							</p>
						</div>
						<div className="flex shrink-0 items-center gap-2">
							<SocialLinks className="hidden sm:flex" />
							<Link href="/invite" className={cn(buttonVariants({ variant: "secondary" }), "group/cta h-11 shrink-0 gap-1.5 px-4 text-sm font-bold active:scale-[0.97] sm:h-10 sm:px-5")}>
								<InviteCtaIcon size={16} />
								<span className="sm:hidden">초대하기</span>
								<span className="hidden sm:inline">시루봇 초대하기</span>
							</Link>
						</div>
					</div>

					<div className="divide-y divide-border-subtle sm:flex sm:justify-between sm:divide-y-0 lg:justify-end lg:gap-16 xl:gap-20">
						{linkGroups.map((group) => (
							<nav
								key={group.title}
								aria-label={group.title}
								className="grid grid-cols-[4.25rem_minmax(0,1fr)] items-baseline gap-x-3 py-0.5 first:pt-0 last:pb-0 sm:block sm:space-y-4 sm:py-0"
							>
								<h2 className="text-xs font-semibold text-muted-foreground sm:text-sm">{group.title}</h2>
								<ul className="flex flex-wrap gap-x-5 sm:block sm:space-y-2">
									{group.links.map((link) => (
										<li key={link.label}>
											<FooterAnchor link={link} />
										</li>
									))}
								</ul>
							</nav>
						))}
					</div>
				</div>

				<div className="mt-5 flex items-center justify-between gap-4 border-t border-border-subtle pt-4 sm:mt-10 sm:pt-6">
					<p className="break-keep text-xs font-medium text-muted-foreground">© 2026 mochiLabs. Discord와 관계없는 커뮤니티 프로젝트예요.</p>
					<SocialLinks className="sm:hidden" />
				</div>
			</div>
		</footer>
	);
}
