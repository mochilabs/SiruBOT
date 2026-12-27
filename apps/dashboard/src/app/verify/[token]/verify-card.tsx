import type { CSSProperties, ReactNode } from "react";
import type { VerifyPage } from "@sirubot/utils/security";

import { GuildIcon } from "@/components/servers/guild-icon";

export const VERIFY_DEFAULT_ACCENT = "#ff85c0";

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

/** The frame a server decorates. What it cannot change is the last line, so nobody can pass this page off as a sign-in. */
export function VerifyCard({ page, guild, children }: { page: VerifyPage; guild: { id: string; name: string; icon: string | null }; children: ReactNode }) {
	return (
		<section className="overflow-hidden rounded-card bg-card shadow-md">
			{page.imageUrl ? (
				// eslint-disable-next-line @next/next/no-img-element
				<img src={page.imageUrl} alt="" className="aspect-[5/2] w-full object-cover" />
			) : (
				<div aria-hidden className="h-2" style={accentStyle(page)} />
			)}
			<div className="flex flex-col items-center gap-5 p-6 text-center">
				<div className="flex items-center gap-2.5">
					<GuildIcon guild={guild} className="size-10" />
					<p className="min-w-0 text-sm font-semibold break-words text-foreground">{guild.name}</p>
				</div>
				{children}
				<p className="w-full border-t border-border-subtle pt-4 text-xs text-muted-foreground">
					시루봇의 인증 페이지예요. 비밀번호, QR 코드, 결제 정보는 묻지 않아요.
				</p>
			</div>
		</section>
	);
}

export function VerifyTexts({ title, description, heading: Heading = "h1" }: { title: string; description: string; heading?: "h1" | "p" }) {
	return (
		<div className="flex flex-col gap-2">
			<Heading className="text-2xl font-bold break-words text-foreground">{title}</Heading>
			<p className="text-sm break-words whitespace-pre-line text-muted-foreground">{description}</p>
		</div>
	);
}

export function VerifyNotice({ title, description }: { title: string; description: string }) {
	return (
		<section className="flex flex-col items-center gap-5 rounded-card bg-card p-8 text-center shadow-md">
			<VerifyTexts title={title} description={description} />
		</section>
	);
}
