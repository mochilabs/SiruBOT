"use client";

import { type ReactNode, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";

import { DiscordMark } from "@/components/discord-mark";
import { HeroDashboardStage } from "@/components/home/hero-stage-dashboard";
import { HomeTracksProvider } from "@/components/home/home-tracks-context";
import { FALLBACK_TRACKS } from "@/components/home/previews/tracks";
import { LOGIN_LEAD, LOGIN_PRIVACY, LOGIN_TITLE, LoginBenefits, LoginBento, MutedLoginBento } from "@/components/login/login-showcase";
import { Button } from "@/components/ui/button";
import { SIRU_ASSETS } from "@/lib/brand-assets";
import { cn } from "@/lib/utils";

import { CenteredStatus } from "../_status/centered-status";
import { VariantBar } from "../_status/variant-bar";

type Variant = "current" | "center" | "bento" | "gaze";
type GazeSide = "quiet" | "none";

const VARIANTS = [
	{ value: "current", label: "지금" },
	{ value: "center", label: "가운데" },
	{ value: "bento", label: "벤토" },
	{ value: "gaze", label: "시선" },
] as const;

const DESCRIPTION = "Discord 계정으로 로그인하면 플레이리스트, 서버 설정, 웹 플레이어를 이어서 쓸 수 있어요.";
function DiscordButton({ className }: { className?: string }) {
	return (
		<Button type="button" variant="cta" className={cn("h-12 w-full gap-2.5 bg-discord-primary px-8 text-base font-bold text-white hover:bg-discord-primary/90", className)}>
			<DiscordMark className="h-5 w-5" />
			Discord로 계속하기
		</Button>
	);
}

function BackHome() {
	return (
		<Link href="/" className="group flex min-h-11 items-center gap-1.5 text-sm font-medium text-muted-foreground transition-colors duration-fast hover:text-foreground">
			<ChevronLeft className="h-4 w-4 transition-transform duration-fast group-hover:-translate-x-0.5" aria-hidden />
			홈으로 돌아가기
		</Link>
	);
}

function SplitCopy() {
	return (
		<div className="flex flex-col items-start gap-8">
			<div className="space-y-4">
				<h1 className="break-keep text-4xl font-bold tracking-[-0.02em] text-foreground sm:text-5xl">{LOGIN_TITLE}</h1>
				<p className="max-w-md break-keep text-base font-medium leading-relaxed text-muted-foreground sm:text-lg">{DESCRIPTION}</p>
			</div>
			<div className="flex w-full max-w-sm flex-col items-start gap-4">
				<DiscordButton />
				<BackHome />
			</div>
		</div>
	);
}

function CurrentLogin() {
	return (
		<main className="mx-auto grid min-h-[calc(100svh-var(--navbar-h))] w-full max-w-7xl items-center gap-10 px-4 py-12 sm:px-6 lg:grid-cols-2 lg:gap-16 lg:px-8">
			<SplitCopy />
			<div className="hidden h-[30rem] overflow-hidden rounded-card ring-1 ring-border-subtle lg:block" aria-hidden inert>
				<HomeTracksProvider tracks={FALLBACK_TRACKS}>
					<HeroDashboardStage />
				</HomeTracksProvider>
			</div>
		</main>
	);
}

function CenterLogin() {
	return (
		<CenteredStatus
			title={LOGIN_TITLE}
			description={DESCRIPTION}
			visual={<Image src={SIRU_ASSETS.avatar} alt="" width={88} height={88} className="size-22 rounded-guild bg-surface-2" priority />}
			actions={
				<div className="flex w-full flex-col items-center gap-2 sm:w-80">
					<DiscordButton />
					<BackHome />
				</div>
			}
			footer={<p className="max-w-sm break-keep text-xs text-muted-foreground">시루는 서버 목록과 프로필만 읽어요. 메시지나 비밀번호는 받지 않아요.</p>}
		/>
	);
}

function BentoLogin() {
	return (
		<main className="mx-auto grid min-h-[calc(100svh-var(--navbar-h))] w-full max-w-7xl items-center gap-10 px-4 py-12 sm:px-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-16 lg:px-8">
			<SplitCopy />
			<div className="hidden lg:block">
				<LoginBento />
			</div>
		</main>
	);
}

function GazeStep({ n, show, children }: { n: number; show: boolean; children: ReactNode }) {
	return (
		<div className="relative">
			{show && (
				<span aria-hidden className="absolute -left-7 top-1.5 flex size-5 items-center justify-center rounded-full bg-primary-control text-xs font-bold text-primary-control-text max-lg:hidden">
					{n}
				</span>
			)}
			{children}
		</div>
	);
}

// One saturated element (the Discord button) on a left reading column; the preview is muted so it is read last.
function GazeLogin({ showOrder, side }: { showOrder: boolean; side: GazeSide }) {
	return (
		<main className="mx-auto grid min-h-[calc(100svh-var(--navbar-h))] w-full max-w-7xl items-center gap-10 px-4 py-12 sm:px-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-16 lg:px-8">
			<div className="flex max-w-md flex-col gap-7">
				<GazeStep n={1} show={showOrder}>
					<h1 className="break-keep text-4xl font-bold tracking-[-0.02em] text-foreground sm:text-5xl">{LOGIN_TITLE}</h1>
				</GazeStep>
				<GazeStep n={2} show={showOrder}>
					<p className="break-keep text-base font-medium leading-relaxed text-muted-foreground sm:text-lg">{LOGIN_LEAD}</p>
				</GazeStep>
				<GazeStep n={3} show={showOrder}>
					<div className="flex flex-col gap-3">
						<DiscordButton />
						<p className="break-keep text-xs text-muted-foreground">{LOGIN_PRIVACY}</p>
					</div>
				</GazeStep>
				<GazeStep n={4} show={showOrder}>
					<LoginBenefits />
				</GazeStep>
				<BackHome />
			</div>
			<div className={cn("relative hidden", side === "quiet" && "lg:block")}>
				<MutedLoginBento />
				{showOrder && (
					<span aria-hidden className="absolute right-4 top-4 flex size-6 items-center justify-center rounded-full bg-surface-3 text-xs font-bold text-foreground">
						5
					</span>
				)}
			</div>
		</main>
	);
}

export function LoginPreview() {
	const [variant, setVariant] = useState<Variant>("gaze");
	const [showOrder, setShowOrder] = useState(true);
	const [gazeSide, setGazeSide] = useState<GazeSide>("quiet");

	return (
		<>
			{variant === "current" && <CurrentLogin />}
			{variant === "center" && <CenterLogin />}
			{variant === "bento" && <BentoLogin />}
			{variant === "gaze" && <GazeLogin showOrder={showOrder} side={gazeSide} />}
			<VariantBar label="로그인 시안" value={variant} options={VARIANTS} onChange={setVariant}>
				{variant === "gaze" && (
					<Button
						type="button"
						variant="ghost"
						size="sm"
						aria-pressed={gazeSide === "none"}
						onClick={() => setGazeSide(gazeSide === "none" ? "quiet" : "none")}
						className={cn("pointer-coarse:min-h-11", gazeSide === "none" && "bg-accent text-accent-foreground")}
					>
						오른쪽 비우기
					</Button>
				)}
				{variant === "gaze" && (
					<Button type="button" variant="ghost" size="sm" aria-pressed={showOrder} onClick={() => setShowOrder(!showOrder)} className={cn("pointer-coarse:min-h-11", showOrder && "bg-accent text-accent-foreground")}>
						시선 순서
					</Button>
				)}
			</VariantBar>
		</>
	);
}
