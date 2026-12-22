"use client";

import { AnimatePresence, m, useReducedMotion, useTransform } from "framer-motion";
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
	SquareSlash,
	Tags,
} from "lucide-react";

import { slideConfigs, type SlideId } from "@/components/home/command-animation/data";
import { motionFast } from "@/components/motion/durations";
import { M3_SPRING } from "@/components/motion/tokens";
import { type PointerDrift, usePointerDrift } from "@/hooks/use-pointer-drift";
import { cn } from "@/lib/utils";

interface SideCard {
	icon: LucideIcon;
	title: string;
	detail: string;
	/** Shows a switched-on toggle; only for features that have one in the dashboard. */
	toggle?: boolean;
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

/** How a scene without a typed command starts. */
const NO_COMMAND_DETAIL: Partial<Record<SlideId, string>> = {
	welcome: "멤버가 들어오면 시루가 먼저 보내요",
	goodbye: "멤버가 나가면 시루가 알아서 보내요",
	rolePanel: "올려 둔 패널에서 버튼만 눌러요",
	musicPanel: "정해 둔 채널에 곡 제목만 적어요",
};

function triggerCard(scene: SlideId | "dashboard"): SideCard {
	if (scene === "dashboard") return { icon: SquareSlash, title: "/설정", detail: "Discord 안에서도 바꿀 수 있어요" };
	const detail = NO_COMMAND_DETAIL[scene];
	if (detail) return { icon: SquareSlash, title: "명령어 없이", detail };
	const config = slideConfigs.find((slide) => slide.id === scene)!;
	return { icon: SquareSlash, title: config.command, detail: config.hint };
}

interface FloatingCardProps {
	card: SideCard;
	source: string;
	drift: PointerDrift;
	/** Pixels the card moves away from the mouse at the edge of the viewport. */
	travel: number;
	delay: number;
	className: string;
}

function FloatingCard({ card, source, drift, travel, delay, className }: FloatingCardProps) {
	const shouldReduce = useReducedMotion();
	const x = useTransform(drift.x, (value) => value * -travel);
	const y = useTransform(drift.y, (value) => value * -travel);
	const hidden = shouldReduce ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.96 };

	return (
		<m.div style={{ x, y }} className={cn("absolute z-10 w-48", className)}>
			<AnimatePresence mode="wait" initial={false}>
				<m.div
					key={`${card.title}-${card.detail}`}
					initial={hidden}
					animate={{ opacity: 1, y: 0, scale: 1, transition: shouldReduce ? { duration: 0 } : { ...M3_SPRING.expressive.slowSpatial, delay } }}
					exit={{ ...hidden, transition: { duration: shouldReduce ? 0 : motionFast } }}
					className="rounded-card bg-surface-2 p-4 shadow-2xl ring-1 ring-border-subtle"
				>
					<div className="flex h-5 items-center gap-1.5 text-xs font-semibold text-muted-foreground">
						<card.icon size={14} className="shrink-0 text-primary-text" />
						{source}
						{card.toggle && (
							<span className="relative ml-auto h-5 w-9 shrink-0 rounded-full bg-primary-control">
								<span className="absolute top-0.5 size-4 translate-x-4.5 rounded-full bg-white shadow-sm" />
							</span>
						)}
					</div>
					<p className="mt-2 break-keep text-base font-bold text-foreground">{card.title}</p>
					<p className="mt-0.5 break-keep text-xs leading-relaxed text-muted-foreground">{card.detail}</p>
				</m.div>
			</AnimatePresence>
		</m.div>
	);
}

/** Decorative cards around the hero stage that follow the example being played. */
export function HeroSideCards({ scene }: { scene: SlideId | "dashboard" }) {
	const { web, server } = PAIRS[scene];
	const drift = usePointerDrift();

	return (
		<div aria-hidden className="pointer-events-none hidden xl:block">
			<FloatingCard card={web} source="대시보드에서" drift={drift} travel={14} delay={0} className="top-28 -left-(--hero-card-outset)" />
			<FloatingCard card={server} source="서버에서" drift={drift} travel={6} delay={0.08} className="top-4 -right-[calc(var(--hero-card-outset)-1.75rem)]" />
			<FloatingCard card={triggerCard(scene)} source="이렇게 시작해요" drift={drift} travel={10} delay={0.16} className="-right-(--hero-card-outset) bottom-20" />
		</div>
	);
}
