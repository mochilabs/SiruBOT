"use client";

import { useState } from "react";
import Link from "next/link";
import { BarChart3, ChevronLeft, Home, ListMusic, Server, Signal } from "lucide-react";

import CurrentNotFound from "@/app/not-found";
import { NotFoundRoom } from "@/components/not-found-room";
import { statusSecondaryActionClass } from "@/components/status-screen";
import { buttonVariants } from "@/components/ui/button-variants";
import { cn } from "@/lib/utils";

import { CenteredStatus, QuickLinks } from "../_status/centered-status";
import { VariantBar } from "../_status/variant-bar";

type Variant = "current" | "center";

const VARIANTS = [
	{ value: "current", label: "지금" },
	{ value: "center", label: "가운데" },
] as const;

const QUICK_LINKS = [
	{ href: "/servers", label: "서버", icon: <Server size={16} aria-hidden /> },
	{ href: "/playlists", label: "플레이리스트", icon: <ListMusic size={16} aria-hidden /> },
	{ href: "/track", label: "차트", icon: <BarChart3 size={16} aria-hidden /> },
	{ href: "/shards", label: "상태", icon: <Signal size={16} aria-hidden /> },
] as const;

function CenterNotFound() {
	return (
		<CenteredStatus
			title="앗, 없는 주소예요"
			description="주소가 바뀌었거나 지워진 페이지예요. 모니터를 누르면 잠깐 놀다 갈 수 있어요."
			visual={<NotFoundRoom className="w-full max-w-sm" />}
			actions={
				<>
					<Link href="/" className={cn(buttonVariants({ variant: "cta" }), "h-11 w-full gap-2.5 px-8 text-base font-bold sm:w-auto")}>
						<Home className="h-5 w-5" aria-hidden />
						홈으로 가기
					</Link>
					<button type="button" onClick={() => window.history.back()} className={statusSecondaryActionClass}>
						<ChevronLeft className="h-4 w-4 transition-transform duration-fast group-hover:-translate-x-0.5" aria-hidden />
						이전으로 가기
					</button>
				</>
			}
			footer={<QuickLinks title="자주 찾는 곳" links={QUICK_LINKS} />}
		/>
	);
}

export function NotFoundPreview() {
	const [variant, setVariant] = useState<Variant>("center");

	return (
		<>
			{variant === "current" ? <CurrentNotFound /> : <CenterNotFound />}
			<VariantBar label="404 시안" value={variant} options={VARIANTS} onChange={setVariant} />
		</>
	);
}
