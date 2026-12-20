"use client";

import { type ReactNode, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { BarChart3, Bell, ChevronLeft, ListMusic, MessageCircle, Music, PartyPopper, PlayCircle, Settings2, Tags } from "lucide-react";

import { DiscordMark } from "@/components/discord-mark";
import { HeroDashboardStage } from "@/components/home/hero-stage-dashboard";
import { HomeTracksProvider } from "@/components/home/home-tracks-context";
import { PixelSpectrum } from "@/components/home/pixel-spectrum";
import { FALLBACK_TRACKS } from "@/components/home/previews/tracks";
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

const TITLE = "로그인하고 서버를 관리해요";
const DESCRIPTION = "Discord 계정으로 로그인하면 플레이리스트, 서버 설정, 웹 플레이어를 이어서 쓸 수 있어요.";
const WEEK = [
	{ day: "월", plays: 120 },
	{ day: "화", plays: 164 },
	{ day: "수", plays: 98 },
	{ day: "목", plays: 182 },
	{ day: "금", plays: 236 },
	{ day: "토", plays: 318 },
	{ day: "일", plays: 166 },
] as const;
const BENEFITS = [
	{ icon: <Settings2 size={16} aria-hidden />, title: "서버 설정", detail: "음악, 환영 카드, 역할 패널을 웹에서 바꿔요" },
	{ icon: <ListMusic size={16} aria-hidden />, title: "플레이리스트", detail: "좋아하는 곡을 모아 두고 어느 서버에서든 틀어요" },
	{ icon: <PlayCircle size={16} aria-hidden />, title: "웹 플레이어", detail: "음성 채널에 있으면 브라우저에서 대기열을 다뤄요" },
] as const;
const ROLES = ["게임", "음악", "그림", "공지 알림"] as const;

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
				<h1 className="break-keep text-4xl font-bold tracking-[-0.02em] text-foreground sm:text-5xl">{TITLE}</h1>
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
			title={TITLE}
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

function Tile({ icon, label, className, children }: { icon: ReactNode; label: string; className?: string; children: ReactNode }) {
	return (
		<div className={cn("flex min-w-0 flex-col gap-4 rounded-card bg-surface-1 p-5", className)}>
			<p className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
				{icon}
				{label}
			</p>
			{children}
		</div>
	);
}

function BentoGrid({ quiet = false, className }: { quiet?: boolean; className?: string }) {
	const track = FALLBACK_TRACKS[1];
	const max = Math.max(...WEEK.map((entry) => entry.plays));

	return (
		<div className={cn("grid h-[32rem] grid-cols-4 grid-rows-3 gap-3", className)} aria-hidden inert>
			<Tile icon={<Music size={14} />} label="지금 재생" className="col-span-2 row-span-2 justify-between">
				<div className="relative flex aspect-video w-full items-center justify-center overflow-hidden rounded-control bg-surface-2 text-muted-foreground">
					{quiet ? <Music size={28} aria-hidden /> : <Image src={track.thumbnail} alt="" fill sizes="20rem" className="object-cover" />}
				</div>
				<div className="space-y-3">
					<div className="min-w-0">
						<p className="truncate text-base font-semibold text-foreground">{track.title}</p>
						<p className="truncate text-xs text-muted-foreground">{track.artist}</p>
					</div>
					<div className="flex items-center gap-2 text-2xs tabular-nums text-muted-foreground">
						<span>1:24</span>
						<span className="relative h-1 flex-1 overflow-hidden rounded-full bg-surface-3">
							<span className="absolute inset-y-0 left-0 w-[36%] rounded-full bg-primary-control" />
						</span>
						<span>{track.duration}</span>
					</div>
					<PixelSpectrum playing className="h-6 w-full" />
				</div>
			</Tile>

			<Tile icon={<BarChart3 size={14} />} label="이번 주 재생" className="col-span-2">
				<div className="flex flex-1 items-end gap-2">
					{WEEK.map((entry) => (
						<div key={entry.day} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
							<span className={cn("w-full rounded-sm", entry.plays === max ? "bg-primary-control" : "bg-surface-3")} style={{ height: `${(entry.plays / max) * 100}%` }} />
							<span className="text-2xs text-muted-foreground">{entry.day}</span>
						</div>
					))}
				</div>
			</Tile>

			<Tile icon={<PartyPopper size={14} />} label="환영 카드">
				<div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-control bg-primary-control/15 p-3 text-center">
					<Image src={SIRU_ASSETS.avatar} alt="" width={36} height={36} className="size-9 rounded-full" />
					<p className="break-keep text-xs font-semibold text-foreground">어서 와요, 시루님</p>
				</div>
			</Tile>

			<Tile icon={<Tags size={14} />} label="역할 패널">
				<ul className="flex flex-wrap gap-1.5">
					{ROLES.map((role, index) => (
						<li key={role} className={cn("rounded-control-inner px-2 py-1 text-2xs font-medium", index === 1 ? "bg-accent text-accent-foreground" : "bg-surface-2 text-foreground")}>
							{role}
						</li>
					))}
				</ul>
			</Tile>

			<Tile icon={<MessageCircle size={14} />} label="AI 대화" className="col-span-3">
				<div className="flex flex-col gap-2 text-sm">
					<p className="self-end rounded-card bg-surface-3 px-3 py-1.5 text-foreground">오늘 비 와?</p>
					<p className="max-w-[85%] break-keep rounded-card bg-primary-control/15 px-3 py-1.5 text-foreground">서울은 오후 3시부터 비가 와요. 우산 챙겨요.</p>
				</div>
			</Tile>

			<Tile icon={<Bell size={14} />} label="소식 알림">
				<p className="text-2xl font-bold tabular-nums text-foreground">12</p>
				<p className="-mt-3 text-xs text-muted-foreground">오늘 보낸 방송 알림</p>
			</Tile>
		</div>
	);
}

function BentoLogin() {
	return (
		<main className="mx-auto grid min-h-[calc(100svh-var(--navbar-h))] w-full max-w-7xl items-center gap-10 px-4 py-12 sm:px-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-16 lg:px-8">
			<SplitCopy />
			<div className="hidden lg:block">
				<BentoGrid />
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
					<h1 className="break-keep text-4xl font-bold tracking-[-0.02em] text-foreground sm:text-5xl">{TITLE}</h1>
				</GazeStep>
				<GazeStep n={2} show={showOrder}>
					<p className="break-keep text-base font-medium leading-relaxed text-muted-foreground sm:text-lg">Discord 계정 하나로 바로 시작해요. 따로 가입할 필요 없어요.</p>
				</GazeStep>
				<GazeStep n={3} show={showOrder}>
					<div className="flex flex-col gap-3">
						<DiscordButton />
						<p className="break-keep text-xs text-muted-foreground">서버 목록과 프로필만 읽어요. 메시지나 비밀번호는 받지 않아요.</p>
					</div>
				</GazeStep>
				<GazeStep n={4} show={showOrder}>
					<ul className="flex flex-col gap-4 border-t border-border-subtle pt-6">
						{BENEFITS.map((benefit) => (
							<li key={benefit.title} className="flex items-start gap-3">
								<span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-control bg-surface-2 text-muted-foreground">{benefit.icon}</span>
								<div className="min-w-0">
									<p className="text-sm font-semibold text-foreground">{benefit.title}</p>
									<p className="break-keep text-xs text-muted-foreground">{benefit.detail}</p>
								</div>
							</li>
						))}
					</ul>
				</GazeStep>
				<BackHome />
			</div>
			<div className={cn("relative hidden", side === "quiet" && "lg:block")}>
				{/* Shrink the whole grid with zoom; shrinking the tiles instead makes their content overflow. */}
				<div className="ml-auto w-[40rem] opacity-35 saturate-0 [mask-image:linear-gradient(to_right,transparent,#000_45%)] [zoom:0.8]">
					<BentoGrid quiet />
				</div>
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
