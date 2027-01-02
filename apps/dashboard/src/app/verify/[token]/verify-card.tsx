import type { CSSProperties, ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { VERIFY_SERVER_PICTURE, type VerifyPage } from "@sirubot/utils/security";
import { ShieldCheck } from "lucide-react";

import { GuildIcon } from "@/components/servers/guild-icon";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { SIRU_ASSETS } from "@/lib/brand-assets";
import { discordGuildBannerUrl, discordGuildSplashUrl, discordGuildUrl } from "@/lib/discord-cdn";

export const VERIFY_DEFAULT_ACCENT = "#f98aa0";

/** White while it is readable (4.5:1) on the color the server picked, else dark. */
export function readableOn(hex: string): string {
	const [r, g, b] = [1, 3, 5].map((at) => {
		const value = parseInt(hex.slice(at, at + 2), 16) / 255;
		return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
	}) as [number, number, number];
	const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
	return 1.05 / (luminance + 0.05) >= 4.5 ? "#ffffff" : "#1a191b";
}

export function accentStyle(page: VerifyPage): CSSProperties {
	const color = page.accentColor ?? VERIFY_DEFAULT_ACCENT;
	return { backgroundColor: color, color: readableOn(color) };
}

export interface VerifyGuild {
	id: string;
	name: string;
	icon: string | null;
	banner: string | null;
	splash: string | null;
}

/** A server that later removes its banner falls back to the plain look. */
export function verifyPictures(page: VerifyPage, guild: VerifyGuild): { banner: string | null; background: string | null } {
	return {
		banner: page.imageUrl === VERIFY_SERVER_PICTURE ? guild.banner && discordGuildBannerUrl(guild.id, guild.banner) : page.imageUrl,
		background: page.backgroundUrl === VERIFY_SERVER_PICTURE ? guild.splash && discordGuildSplashUrl(guild.id, guild.splash) : page.backgroundUrl,
	};
}

export const backgroundStyle = (url: string): CSSProperties => ({ backgroundImage: `url(${JSON.stringify(url)})` });

/** The frame a server decorates. What it cannot change is the last line, so nobody can pass this page off as a sign-in. */
export function VerifyCard({ page, guild, children }: { page: VerifyPage; guild: VerifyGuild; children: ReactNode }) {
	const { banner } = verifyPictures(page, guild);
	return (
		<section className="w-full overflow-hidden rounded-card border border-border-subtle bg-card shadow-2xl">
			{banner ? (
				// eslint-disable-next-line @next/next/no-img-element
				<img src={banner} alt="" className="aspect-[5/2] w-full object-cover" />
			) : (
				<div aria-hidden className="h-1.5" style={accentStyle(page)} />
			)}
			<div className="flex flex-col items-center gap-6 px-6 py-8 text-center sm:px-8">
				<div className="flex flex-col items-center gap-2.5">
					<GuildIcon guild={guild} className="size-16 text-2xl" />
					<p className="min-w-0 text-sm font-medium break-words text-muted-foreground">{guild.name}</p>
				</div>
				{children}
				<div className="flex w-full flex-col gap-2 border-t border-border-subtle pt-5 text-muted-foreground">
					<p className="flex items-center justify-center gap-1.5 text-xs">
						<ShieldCheck size={16} aria-hidden className="shrink-0" />
						<span>
							로그인 없이 인증해요. <VerifyLink href="/privacy">개인정보처리방침</VerifyLink>
						</span>
					</p>
					<VerifyBrand />
				</div>
			</div>
		</section>
	);
}

/** Opens a new tab, so the member never loses the one-time page. */
function VerifyLink({ href, children }: { href: string; children: ReactNode }) {
	return (
		<Link
			href={href}
			target="_blank"
			rel="noreferrer"
			className="rounded-control-inner font-medium text-foreground underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden"
		>
			{children}
		</Link>
	);
}

function VerifyBrand() {
	return (
		<p className="flex items-center justify-center gap-1.5 text-xs">
			<Image src={SIRU_ASSETS.peeking} alt="" width={18} height={18} className="size-4.5 shrink-0 rounded-full bg-surface-2" />
			<span>
				시루가 보호 중이에요. <VerifyLink href="/invite">초대하기</VerifyLink>
			</span>
		</p>
	);
}

export interface VerifyAccount {
	name: string;
	handle: string | null;
	avatar: string | null;
}

export const NOT_ME_LABEL = "내가 아닌가요?";

/** Which Discord account gets the role. */
export function VerifyMemberRow({ account, action }: { account: VerifyAccount; action?: ReactNode }) {
	return (
		<div className="flex w-full items-center gap-3 rounded-control bg-surface-2 py-3 pr-2 pl-4 text-left">
			<Avatar src={account.avatar} fallback={account.name} size="sm" />
			<div className="min-w-0 flex-1">
				<p className="truncate text-sm font-semibold text-foreground">{account.name}</p>
				{account.handle && <p className="truncate text-xs text-muted-foreground">@{account.handle}</p>}
			</div>
			{action && <div className="shrink-0">{action}</div>}
		</div>
	);
}

export function VerifyTexts({ title, description, heading: Heading = "h1" }: { title: string; description: string; heading?: "h1" | "p" }) {
	return (
		<div className="flex flex-col gap-2">
			<Heading className="text-2xl font-bold break-words text-foreground">{title}</Heading>
			<p className="text-sm break-keep text-pretty wrap-anywhere whitespace-pre-line text-muted-foreground">{description}</p>
		</div>
	);
}

export const BACK_TO_SERVER_LABEL = "서버로 돌아가기";

export function BackToServer({ guildId, page }: { guildId: string; page: VerifyPage }) {
	return (
		<Button size="lg" nativeButton={false} render={<a href={discordGuildUrl(guildId)} rel="noreferrer" />} className="min-h-11 w-full" style={accentStyle(page)}>
			{BACK_TO_SERVER_LABEL}
		</Button>
	);
}

export function VerifyNotice({ title, description, children }: { title: string; description: string; children?: ReactNode }) {
	return (
		<section className="flex flex-col items-center gap-5 rounded-card bg-card p-8 text-center shadow-md">
			<VerifyTexts title={title} description={description} />
			{children}
		</section>
	);
}
