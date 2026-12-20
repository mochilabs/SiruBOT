import Image from "next/image";
import Link from "next/link";

import { InviteCtaIcon } from "@/components/home/cta-icons";
import { buttonVariants } from "@/components/ui/button-variants";
import { SIRU_ASSETS } from "@/lib/brand-assets";
import { cn } from "@/lib/utils";

const footerLink = "inline-flex min-h-7 items-center rounded-control-inner text-sm font-medium text-muted-foreground transition-colors duration-fast hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-sm:min-h-11 max-sm:min-w-11";

interface FooterLink {
	label: string;
	href: string;
	internal: boolean;
}

const TOS_URL = process.env.NEXT_PUBLIC_TOS_URL;
const PRIVACY_URL = process.env.NEXT_PUBLIC_PRIVACY_POLICY_URL;
const SUPPORT_SERVER = process.env.NEXT_PUBLIC_SUPPORT_SERVER;

const linkGroups: Array<{ title: string; links: FooterLink[] }> = [
	{
		title: '기능',
		links: [
			{ label: '주요 기능', href: '/#features', internal: true },
			{ label: '차트', href: '/track', internal: true },
			{ label: '플레이리스트', href: '/playlists', internal: true },
		],
	},
	{
		title: '바로가기',
		links: [
			{ label: '서버', href: '/servers', internal: true },
			{ label: '프로필', href: '/profile', internal: true },
			{ label: '상태', href: '/shards', internal: true },
		],
	},
	{
		title: '프로젝트',
		links: [
			{ label: 'GitHub', href: 'https://github.com/mochiLabs/SiruBOT', internal: false },
			{ label: '오픈소스 라이선스', href: '/licenses', internal: true },
			{ label: '만든 사람들', href: '/contributors', internal: true },
		],
	},
	{
		title: '지원',
		links: [
			...(SUPPORT_SERVER ? [{ label: '공식 Discord', href: SUPPORT_SERVER, internal: false }] : []),
			{ label: '이용약관', href: TOS_URL || '/terms', internal: !TOS_URL },
			{ label: '개인정보처리방침', href: PRIVACY_URL || '/privacy', internal: !PRIVACY_URL },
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

export function Footer() {
	return (
		<footer className="bg-surface-1 pb-(--bottom-chrome)">
			<div className="mx-auto w-full max-w-7xl px-(--page-margin) pt-7 pb-6 sm:pt-12 sm:pb-8">
				<div className="grid gap-6 sm:gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,2.2fr)] lg:gap-16">
					<div className="flex items-center justify-between gap-3 sm:gap-6 lg:flex-col lg:items-start lg:justify-start lg:gap-5">
						<div className="space-y-3">
							<Link href="/" className="inline-flex min-h-11 items-center gap-2 rounded-control focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:gap-2.5">
								<span className="relative block h-8 w-8 overflow-hidden rounded-full sm:h-10 sm:w-10">
									<Image src={SIRU_ASSETS.avatar} alt="" fill className="object-cover" sizes="40px" />
								</span>
								<span className="font-title translate-y-[0.1em] text-xl font-normal tracking-[-0.02em] text-foreground sm:text-2xl">시루봇</span>
							</Link>
							<p className="hidden break-keep text-sm lg:max-w-xs font-medium leading-relaxed text-muted-foreground sm:block">
								음악 재생부터 AI 채팅, 서버 관리까지 하는 Discord 봇이에요.
							</p>
						</div>
						<Link href="/invite" className={cn(buttonVariants({ variant: "secondary" }), "group/cta h-11 shrink-0 gap-1.5 px-4 text-sm font-bold active:scale-[0.97] sm:h-10 sm:px-5")}>
							<InviteCtaIcon size={16} />
							<span className="sm:hidden">초대하기</span>
							<span className="hidden sm:inline">시루봇 초대하기</span>
						</Link>
					</div>

					<div className="divide-y divide-border-subtle sm:grid sm:grid-cols-4 sm:gap-8 sm:divide-y-0">
						{linkGroups.map((group) => (
							<nav
								key={group.title}
								aria-label={group.title}
								className="grid grid-cols-[4.25rem_minmax(0,1fr)] items-baseline gap-x-3 py-0.5 first:pt-0 last:pb-0 sm:block sm:space-y-3 sm:py-0"
							>
								<h2 className="text-sm font-bold text-foreground">{group.title}</h2>
								<ul className="flex flex-wrap gap-x-4 sm:block sm:space-y-1">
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

				<p className="mt-5 border-t border-border-subtle pt-4 text-xs font-medium text-muted-foreground sm:mt-10 sm:pt-6">
					© 2026 mochiLabs. Discord와 관계없는 커뮤니티 프로젝트예요.
				</p>
			</div>
		</footer>
	);
}
