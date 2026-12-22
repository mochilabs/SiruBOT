"use client";

import { AnimatePresence, m, type MotionValue, useReducedMotion, useTransform } from "framer-motion";
import {
	AudioLines,
	Bot,
	CalendarCheck,
	CloudSun,
	Dices,
	Headphones,
	Image as ImageIcon,
	ListMusic,
	type LucideIcon,
	Mic,
	MonitorPlay,
	Pin,
	Sparkles,
	Tags,
} from "lucide-react";

import type { SlideId } from "@/components/home/command-animation/data";
import { M3_SPRING } from "@/components/motion/tokens";
import { cn } from "@/lib/utils";

interface SideCard {
	icon: LucideIcon;
	title: string;
	detail: string;
	/** Shows a switched-on toggle; only for features that have one in the dashboard. */
	toggle?: boolean;
}

interface Parallax {
	x: MotionValue<number>;
	y: MotionValue<number>;
}

interface SideCardPair {
	web: SideCard;
	server: SideCard;
}

const WEB_PLAYER: SideCard = { icon: MonitorPlay, title: "웹 플레이어", detail: "브라우저에서도 같이 조작해요" };

const PAIRS: Record<SlideId | "dashboard", SideCardPair> = {
	nowplaying: { web: WEB_PLAYER, server: { icon: Headphones, title: "지금 재생 중", detail: "버튼으로 바로 넘기고 멈춰요" } },
	play: { web: { icon: AudioLines, title: "자동 믹스", detail: "곡과 곡 사이를 이어요" }, server: { icon: ListMusic, title: "대기열에 추가", detail: "제목이나 링크면 충분해요" } },
	recommend: { web: { icon: Sparkles, title: "추천곡 자동 재생", detail: "비슷한 곡을 이어 틀어요", toggle: true }, server: { icon: ListMusic, title: "추천곡 4곡", detail: "대기열에 한 번에 담았어요" } },
	queue: { web: WEB_PLAYER, server: { icon: ListMusic, title: "대기열 정리", detail: "골라서 재생하거나 빼요" } },
	ai: { web: { icon: Bot, title: "AI 대화", detail: "채널마다 켜고 꺼요", toggle: true }, server: { icon: Sparkles, title: "말로 부탁하기", detail: "알아듣고 노래까지 틀어요" } },
	playlist: { web: { icon: ListMusic, title: "플레이리스트", detail: "웹에서 만들고 고쳐요" }, server: { icon: Headphones, title: "한 번에 재생", detail: "저장한 곡을 전부 불러와요" } },
	weather: { web: { icon: Bot, title: "AI 대화", detail: "날씨도 말로 물어봐요", toggle: true }, server: { icon: CloudSun, title: "지금 날씨", detail: "지역 이름만 알려 주세요" } },
	dice: { web: { icon: Dices, title: "숫자 세기", detail: "놀이 채널을 정해요", toggle: true }, server: { icon: Dices, title: "주사위 굴리기", detail: "결과는 다 같이 봐요" } },
	tts: { web: { icon: Mic, title: "채팅 읽어주기", detail: "목소리와 발음을 골라요", toggle: true }, server: { icon: Mic, title: "음성 채널에서 읽기", detail: "마이크 없이도 함께해요" } },
	checkin: { web: { icon: CalendarCheck, title: "출석 기록", detail: "프로필에서 모아 봐요" }, server: { icon: CalendarCheck, title: "오늘 출석 완료", detail: "매일 하면 연속 기록이 쌓여요" } },
	welcome: { web: { icon: ImageIcon, title: "환영 카드", detail: "배경과 문구를 꾸며요", toggle: true }, server: { icon: ImageIcon, title: "새 멤버 입장", detail: "카드로 먼저 반겨요" } },
	goodbye: { web: { icon: ImageIcon, title: "작별 인사", detail: "떠날 때 문구를 정해요", toggle: true }, server: { icon: ImageIcon, title: "멤버 퇴장", detail: "조용히 배웅해요" } },
	rolePanel: { web: { icon: Tags, title: "역할 패널", detail: "버튼과 역할을 연결해요" }, server: { icon: Tags, title: "역할 받기", detail: "버튼 한 번이면 끝나요" } },
	musicPanel: { web: { icon: Pin, title: "음악 채널", detail: "패널을 둘 채널을 골라요" }, server: { icon: Headphones, title: "제목만 치면 재생", detail: "패널은 늘 그 자리에 있어요" } },
	dashboard: { web: { icon: MonitorPlay, title: "설치 없이 웹에서", detail: "서버를 고르고 바로 바꿔요" }, server: { icon: Sparkles, title: "바로 반영", detail: "바꾼 설정이 Discord에 적용돼요" } },
};

interface FloatingCardProps {
	card: SideCard;
	source: string;
	side: "left" | "right";
	parallax: Parallax;
	/** Pixels the card travels at the edge of the viewport. */
	depth: number;
	className: string;
}

function FloatingCard({ card, source, side, parallax, depth, className }: FloatingCardProps) {
	const shouldReduce = useReducedMotion();
	const x = useTransform(parallax.x, (value) => value * depth);
	const y = useTransform(parallax.y, (value) => value * depth);
	const offset = shouldReduce ? 0 : side === "left" ? -16 : 16;

	return (
		<m.div style={{ x, y }} className={cn("absolute z-10 w-56", className)}>
			<AnimatePresence mode="wait" initial={false}>
				<m.div
					key={card.title}
					initial={{ opacity: 0, x: offset }}
					animate={{ opacity: 1, x: 0 }}
					exit={{ opacity: 0, x: offset }}
					transition={shouldReduce ? { duration: 0 } : { x: M3_SPRING.expressive.defaultSpatial, opacity: M3_SPRING.expressive.defaultEffects }}
					className="flex items-center gap-3 rounded-card bg-surface-2 p-4 shadow-lg ring-1 ring-border-subtle"
				>
					<div className="min-w-0 flex-1">
						<p className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
							<card.icon size={14} className="shrink-0 text-primary-text" />
							{source}
						</p>
						<p className="mt-1.5 break-keep text-base font-bold text-foreground">{card.title}</p>
						<p className="mt-0.5 break-keep text-xs text-muted-foreground">{card.detail}</p>
					</div>
					{card.toggle && (
						<span className="relative h-5 w-9 shrink-0 rounded-full bg-primary-control">
							<span className="absolute top-0.5 size-4 translate-x-4.5 rounded-full bg-white shadow-sm" />
						</span>
					)}
				</m.div>
			</AnimatePresence>
		</m.div>
	);
}

/** Decorative cards beside the hero stage that follow the example being played. */
export function HeroSideCards({ scene, parallax }: { scene: SlideId | "dashboard"; parallax: Parallax }) {
	const { web, server } = PAIRS[scene];

	return (
		<div aria-hidden className="pointer-events-none hidden xl:block">
			<FloatingCard card={server} source="서버에서" side="right" parallax={parallax} depth={18} className="top-9 -right-(--hero-card-outset)" />
			<FloatingCard card={web} source="대시보드에서" side="left" parallax={parallax} depth={26} className="-bottom-3 -left-(--hero-card-outset)" />
		</div>
	);
}
