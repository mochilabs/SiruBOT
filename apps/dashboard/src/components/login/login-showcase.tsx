import type { ReactNode } from "react";
import Image from "next/image";
import { BarChart3, Bell, ListMusic, MessageCircle, Music, PartyPopper, PlayCircle, Settings2, Tags } from "lucide-react";

import { PixelSpectrum } from "@/components/home/pixel-spectrum";
import { FALLBACK_TRACKS } from "@/components/home/previews/tracks";
import { SIRU_ASSETS } from "@/lib/brand-assets";
import { cn } from "@/lib/utils";

export const LOGIN_TITLE = "로그인하고 서버를 관리해요";
export const LOGIN_LEAD = "Discord 계정 하나로 바로 시작해요. 따로 가입할 필요 없어요.";
export const LOGIN_PRIVACY = "서버 목록과 프로필만 읽어요. 메시지나 비밀번호는 받지 않아요.";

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

export function LoginBenefits() {
	return (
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

export function LoginBento({ quiet = false, className }: { quiet?: boolean; className?: string }) {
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

// Greyed and faded toward the copy so the Discord button stays the first thing the eye lands on.
export function MutedLoginBento() {
	return (
		// Shrink the whole grid with zoom; shrinking the tiles instead makes their content overflow.
		<div className="ml-auto w-[40rem] opacity-35 saturate-0 [mask-image:linear-gradient(to_right,transparent,#000_45%)] [zoom:0.8]">
			<LoginBento quiet />
		</div>
	);
}
