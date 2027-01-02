"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { BarChart3, ChevronLeft, Home, ListMusic, Server } from "lucide-react";

import { statusButtonClass, StatusPage, StatusRowBody, statusRowClass } from "@/components/status-page";
import { Button, buttonVariants } from "@/components/ui/button";
import { CTA_HOVER } from "@/components/ui/button-variants";
import { cn } from "@/lib/utils";

const DESTINATIONS = [
	{ href: "/servers", title: "서버", detail: "내 서버를 고르고 설정을 바꿔요", icon: <Server size={16} /> },
	{ href: "/playlists", title: "플레이리스트", detail: "모아 둔 곡을 보고 바로 틀어요", icon: <ListMusic size={16} /> },
	{ href: "/track", title: "차트", detail: "요즘 많이 들은 곡을 봐요", icon: <BarChart3 size={16} /> },
] as const;

export default function NotFound() {
	const router = useRouter();
	const pathname = usePathname();

	const goBack = () => {
		if (window.history.length > 1) window.history.back();
		else router.push("/");
	};

	return (
		<StatusPage
			code="404"
			title="없는 주소예요"
			lead="주소가 바뀌었거나 지워진 페이지예요."
			actions={
				<>
					<Link href="/" className={cn(buttonVariants({ variant: "cta", size: "xl" }), statusButtonClass)}>
						<Home size={18} aria-hidden />
						홈으로 가기
					</Link>
					<Button variant="secondary" size="xl" onClick={goBack} className={cn(CTA_HOVER, statusButtonClass)}>
						<ChevronLeft size={18} aria-hidden />
						이전으로
					</Button>
				</>
			}
			detail={
				<p title={pathname ?? "/"} className="max-w-full self-start truncate rounded-control bg-surface-2 px-3 py-1.5 font-mono text-sm text-muted-foreground">
					{pathname ?? "/"}
				</p>
			}
			links={DESTINATIONS.map((item) => (
				<li key={item.href}>
					<Link href={item.href} className={statusRowClass}>
						<StatusRowBody icon={item.icon} title={item.title} detail={item.detail} />
					</Link>
				</li>
			))}
		/>
	);
}
