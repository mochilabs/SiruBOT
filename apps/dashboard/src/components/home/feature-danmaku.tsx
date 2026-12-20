"use client";

import type { CSSProperties } from "react";

import { cn } from "@/lib/utils";

/** Every feature, grouped by field (music, server, AI and news, community). */
const FEATURE_GROUPS: readonly (readonly string[])[] = [
	[
		"웹 실시간 플레이어",
		"오토믹스와 크로스페이드",
		"10밴드 EQ와 오디오 필터",
		"싱크 가사",
		"추천곡 자동재생",
		"스폰서 구간 건너뛰기",
		"플레이리스트와 즐겨찾기",
		"채팅 TTS",
	],
	[
		"웹 대시보드와 통계",
		"역할 패널",
		"문의 티켓",
		"임시 음성 채널",
		"입장·퇴장 환영 카드",
		"예약 메시지",
		"커스텀 명령어",
		"서버별 봇 프로필",
	],
	[
		"AI 대화",
		"대화 기억",
		"AI 도구 실행",
		"생방송과 새 영상 알림",
		"날씨",
		"택배 조회",
		"별자리 운세",
		"프로필 카드",
	],
	[
		"추첨 이벤트",
		"스타보드",
		"생일 알림",
		"출석 체크",
		"숫자 세기",
		"주사위와 가위바위보",
		"숫자 맞히기",
		"이모지 만들기",
	],
];

const DANMAKU_LANES = 2;
const LANE_SECONDS = [80, 66] as const;

// Each lane mixes the fields so neighbouring chips differ; lane order is offset so columns never line up.
const LANES = Array.from({ length: DANMAKU_LANES }, (_, lane) =>
	FEATURE_GROUPS.flatMap((_, step) => {
		const group = FEATURE_GROUPS[(lane + step) % FEATURE_GROUPS.length]!;
		return group.filter((_, index) => index % DANMAKU_LANES === lane);
	}),
);

function DanmakuChip({ feature }: { feature: string }) {
	return <span className="shrink-0 rounded-full bg-primary-control-text/10 px-3.5 py-2 text-sm font-semibold">{feature}</span>;
}

/** Feature names drift across like chat comments; the real list is for screen readers. */
export function FeatureDanmaku({ reducedMotion, className }: { reducedMotion: boolean; className?: string }) {
	return (
		<>
			<ul className="sr-only">
				{FEATURE_GROUPS.flat().map((feature) => (
					<li key={feature}>{feature}</li>
				))}
			</ul>
			<div
				aria-hidden
				className={cn("group/danmaku flex flex-col gap-2.5 overflow-hidden mask-x-from-85% mask-x-to-100%", className)}
			>
				{LANES.map((lane, index) => (
					<div
						key={index}
						className={cn("flex w-max group-hover/danmaku:[animation-play-state:paused]", !reducedMotion && "animate-danmaku")}
						style={{ "--danmaku-duration": `${LANE_SECONDS[index]}s`, marginLeft: `${index * -5}rem` } as CSSProperties}
					>
						{/* Two equal copies, each with trailing gap, so sliding by -50% lands exactly on the seam. */}
						{(reducedMotion ? [0] : [0, 1]).map((copy) => (
							<div key={copy} className="flex gap-2.5 pr-2.5">
								{lane.map((feature) => (
									<DanmakuChip key={feature} feature={feature} />
								))}
							</div>
						))}
					</div>
				))}
			</div>
		</>
	);
}

