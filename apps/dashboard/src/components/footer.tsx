import Link from "next/link";


const footerLink = "inline-flex min-h-8 items-center rounded-control-inner text-sm font-medium text-muted-foreground transition-colors duration-fast hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11";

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
		<footer className="overflow-hidden bg-surface-1 pb-(--bottom-chrome)">
			<div className="mx-auto w-full max-w-7xl px-(--page-margin) pt-10 sm:pt-14">
				<div className="grid grid-cols-2 gap-x-6 gap-y-8 sm:flex sm:justify-between">
					{linkGroups.map((group) => (
						<nav key={group.title} aria-label={group.title} className="space-y-3">
							<h2 className="text-sm font-bold text-foreground">{group.title}</h2>
							<ul className="space-y-0.5">
								{group.links.map((link) => (
									<li key={link.label}>
										<FooterAnchor link={link} />
									</li>
								))}
							</ul>
						</nav>
					))}
				</div>

				<div className="mt-10 flex items-center justify-between gap-4 border-t border-border-subtle pt-5 text-xs font-medium text-muted-foreground sm:mt-12">
					<p className="break-keep">© 2026 mochiLabs. Discord와 관계없는 커뮤니티 프로젝트예요.</p>
					<a href="#" className="inline-flex min-h-8 shrink-0 items-center rounded-control-inner transition-colors duration-fast hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11">
						맨 위로
					</a>
				</div>
			</div>

			{/* Wordmark cut off by the page edge; decorative, the navbar already names the site. */}
			<p aria-hidden className="font-title mx-auto -mb-[0.22em] mt-2 max-w-7xl select-none px-(--page-margin) text-center text-[min(30vw,24rem)] leading-none tracking-[-0.04em] text-surface-2">
				시루봇
			</p>
		</footer>
	);
}
