"use client";

import { type ReactNode } from "react";
import { useInView } from "react-intersection-observer";
import { m, useReducedMotion } from "framer-motion";

import { ConsolidationTile, type ShowcaseCategory, useAbsorbStory } from "@/components/home/bot-showcase/consolidation-tile";
import { DiceDemo, GiveawayDemo, RolesDemo } from "@/components/home/bot-showcase/demos";
import { GRID_VARIANTS, TILE_VARIANTS, useStep } from "@/components/home/bot-showcase/motion";
import { FailoverTile, FreeTile } from "@/components/home/promise-tiles";
import { SiruIcon } from "@/components/home/siru-icon";
import { type SiruIconName } from "@/lib/brand-assets";
import { cn } from "@/lib/utils";

interface Category {
	id: ShowcaseCategory;
	icon: SiruIconName;
	name: string;
	title: string;
	line: string;
	includes: string;
	periodMs: number;
	Demo: (props: { step: number }) => ReactNode;
}

const CATEGORIES: readonly Category[] = [
	{
		id: "manage",
		icon: "dashboard",
		name: "서버 운영",
		title: "운영진 일은 줄이고",
		line: "역할 지급, 문의 접수, 빈 음성방 정리를 버튼과 자동화에 맡겨요.",
		includes: "역할 패널 · 문의 티켓 · 임시 음성 채널 · 예약 메시지",
		periodMs: 1100,
		Demo: RolesDemo,
	},
	{
		id: "events",
		icon: "speech",
		name: "이벤트",
		title: "모일 이유는 늘리고",
		line: "추첨과 출석, 생일 축하로 멤버가 다시 들어올 일을 만들어요.",
		includes: "추첨 · 출석 · 생일 알림 · 스타보드",
		periodMs: 900,
		Demo: GiveawayDemo,
	},
	{
		id: "play",
		icon: "gamepad",
		name: "놀이",
		title: "채팅은 심심하지 않게",
		line: "주사위, 가위바위보, 숫자 세기로 대화가 끊길 틈이 없어요.",
		includes: "미니게임 · 숫자 세기 · 별자리 운세",
		periodMs: 1600,
		Demo: DiceDemo,
	},
];

function CategoryTile({ category, active, reduced, wide, className }: { category: Category; active: boolean; reduced: boolean; wide?: boolean; className?: string }) {
	const step = useStep(active, reduced, category.periodMs);
	const { Demo } = category;

	return (
		<m.li
			variants={TILE_VARIANTS}
			className={cn(
				"flex min-w-0 flex-col gap-6 rounded-card bg-surface-1 p-5 transition-control sm:p-6",
				wide && "lg:grid lg:grid-cols-2 lg:items-center lg:gap-8",
				className,
			)}
		>
			<div className="flex flex-col">
				<span className="flex items-center gap-2 text-sm font-semibold lg:text-base text-muted-foreground">
					<SiruIcon name={category.icon} size={18} />
					{category.name}
				</span>
				<h3 className="font-title mt-3 break-keep text-2xl font-bold leading-[1.2] lg:text-3xl lg:leading-[1.2] tracking-[-0.02em] text-foreground">{category.title}</h3>
				<p className="mt-2 break-keep text-sm font-medium leading-relaxed text-muted-foreground lg:text-base">{category.line}</p>
				<p className="mt-4 break-keep text-xs font-medium text-muted-foreground lg:text-sm">{category.includes}</p>
			</div>
			<div aria-hidden className={cn("flex h-40 flex-col justify-center overflow-hidden rounded-control bg-surface-2 p-5", !wide && "order-first")}>
				<Demo step={step} />
			</div>
		</m.li>
	);
}

function BentoStage({ reducedMotion }: { reducedMotion: boolean }) {
	const { ref, inView } = useInView({ threshold: 0.2 });
	const absorbedAll = useAbsorbStory(inView, reducedMotion);
	const [manage, events, play] = CATEGORIES;
	const tileProps = (category: Category) => ({ category, active: inView, reduced: reducedMotion });

	return (
		<section ref={ref} className="home-band-alt border-t border-border-subtle py-12 sm:py-16">
			<div className="mx-auto w-full max-w-7xl px-(--page-margin)">
				<h2 className="font-title break-keep text-3xl font-bold leading-[1.15] tracking-[-0.02em] text-foreground sm:text-5xl lg:text-[3.5rem]">봇은 시루 하나면 돼요</h2>
				<p className="mt-3 max-w-2xl break-keep text-base font-medium leading-relaxed text-muted-foreground sm:text-lg lg:text-xl">
					역할 봇, 티켓 봇, 추첨 봇을 따로 들일 필요 없어요. 권한도 설정도 한 번이면 끝나요.
				</p>
				<m.ul
					className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-flow-dense lg:grid-cols-3"
					variants={GRID_VARIANTS}
					initial="hidden"
					whileInView="visible"
					viewport={{ once: true, margin: "-80px" }}
				>
					<ConsolidationTile absorbedAll={absorbedAll} className="md:col-span-2 lg:col-span-1 lg:col-start-3 lg:row-span-2 lg:row-start-1" />
					<CategoryTile {...tileProps(manage)} wide className="md:col-span-2" />
					<CategoryTile {...tileProps(events)} />
					<CategoryTile {...tileProps(play)} />
					<FreeTile className="md:col-span-2" />
					<FailoverTile reducedMotion={reducedMotion} className="md:col-span-2 lg:col-span-1" />
				</m.ul>
			</div>
		</section>
	);
}

export function FeatureShowcaseSection() {
	const reducedMotion = Boolean(useReducedMotion());
	return <BentoStage reducedMotion={reducedMotion} />;
}
