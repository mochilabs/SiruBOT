"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { AnimatePresence, m, type MotionValue, useReducedMotion } from "framer-motion";
import {
	Check,
	ChevronLeft,
	ChevronRight,
	Hash,
	Heart,
	ListMusic,
	Pause,
	Play,
	Repeat,
	SkipBack,
	SkipForward,
	Square,
	Volume2,
} from "lucide-react";

import { SiruIcon } from "@/components/home/siru-icon";
import { motionBase, motionFast, motionSlow } from "@/components/motion/durations";
import { Card } from "@/components/ui/card";
import { SIRU_ASSETS } from "@/lib/brand-assets";
import { cn } from "@/lib/utils";

const BOT_AVATAR = SIRU_ASSETS.avatar;

interface TrackInfo {
	title: string;
	artist: string;
	duration: number;
	thumbnail: string;
}

interface SlideConfig {
	command: string;
	args: string;
	hasTarget: boolean;
	channel: string;
	topic: string;
	hint: string;
	voice?: boolean;
}

export const slideConfigs: SlideConfig[] = [
	{
		command: "/현재곡",
		args: "",
		hasTarget: true,
		channel: "음악-라운지",
		topic: "음성 채널 재생 컨트롤러",
		hint: "지금 재생 중인 곡 정보와 조작 버튼을 띄워요",
		voice: true,
	},
	{
		command: "/재생",
		args: "Lemon",
		hasTarget: true,
		channel: "음악-라운지",
		topic: "음성 채널 재생 컨트롤러",
		hint: "제목·링크로 곡을 찾아 대기열에 추가해요",
		voice: true,
	},
	{
		command: "/음악 추천",
		args: "",
		hasTarget: false,
		channel: "음악-라운지",
		topic: "음성 채널 재생 컨트롤러",
		hint: "현재 곡 분위기에 맞는 추천곡을 추가해요",
		voice: true,
	},
	{
		command: "/대기열 목록",
		args: "",
		hasTarget: true,
		channel: "음악-라운지",
		topic: "음성 채널 재생 컨트롤러",
		hint: "대기열 목록을 보고 페이지를 넘겨요",
		voice: true,
	},
	{
		command: "@시루",
		args: "비 오는 날 들을 노래 하나 틀어줘",
		hasTarget: false,
		channel: "ai-라운지",
		topic: "시루 AI · 대화 맥락과 도구 실행",
		hint: "자연어로 질문하고 필요한 도구를 바로 실행해요",
	},
	{
		command: "/플레이리스트 재생",
		args: "내 노래모음",
		hasTarget: false,
		channel: "음악-라운지",
		topic: "음성 채널 재생 컨트롤러",
		hint: "저장한 플레이리스트를 한 번에 불러와요",
		voice: true,
	},
	{
		command: "/날씨 지금",
		args: "위치:서울",
		hasTarget: false,
		channel: "수다방",
		topic: "일상 · 날씨 · 주사위 미니게임",
		hint: "원하는 지역의 현재 날씨와 습도를 확인해요",
	},
	{
		command: "/주사위",
		args: "개수:2",
		hasTarget: true,
		channel: "수다방",
		topic: "일상 · 날씨 · 주사위 미니게임",
		hint: "원하는 개수와 면으로 주사위를 굴려요",
	},
	{
		command: "/tts 말하기",
		args: "5분 뒤에 시작할게요",
		hasTarget: false,
		channel: "음악-라운지",
		topic: "음성 채널 재생 컨트롤러",
		hint: "음성 채널에 문장을 읽어줘요",
		voice: true,
	},
	{
		command: "/출석",
		args: "",
		hasTarget: false,
		channel: "수다방",
		topic: "일상 · 날씨 · 주사위 미니게임",
		hint: "매일 출석하면 스트릭이 쌓여요",
	},
];

const QUICK_COMMANDS: ReadonlyArray<{ label: string; slide: number }> = [
	{ label: "재생", slide: 1 },
	{ label: "추천", slide: 2 },
	{ label: "대기열", slide: 3 },
	{ label: "TTS", slide: 8 },
	{ label: "AI", slide: 4 },
	{ label: "날씨", slide: 6 },
	{ label: "출석", slide: 9 },
	{ label: "주사위", slide: 7 },
];

const MEMBER_GROUPS: ReadonlyArray<{ name: string; members: ReadonlyArray<{ name: string; status: "online" | "idle" | "dnd" | "offline"; role?: string }> }> = [
	{
		name: "운영진",
		members: [
			{ name: "서누", status: "online", role: "관리자" },
			{ name: "하나", status: "online", role: "운영진" },
		],
	},
	{
		name: "DJ",
		members: [{ name: "민준", status: "idle", role: "DJ" }],
	},
	{
		name: "멤버",
		members: [
			{ name: "지우", status: "online" },
			{ name: "수아", status: "dnd" },
			{ name: "도윤", status: "online" },
			{ name: "예린", status: "idle" },
			{ name: "시루", status: "online", role: "봇" },
		],
	},
];

const MEMBER_STATUS: Record<"online" | "idle" | "dnd" | "offline", string> = {
	online: "bg-success",
	idle: "bg-[#f0b232]",
	dnd: "bg-destructive",
	offline: "bg-discord-text-muted/50",
};

const SIDEBAR_CHANNELS: ReadonlyArray<{ name: string; voice?: boolean; slideIndex: number }> = [
	{ name: "공지", slideIndex: 6 },
	{ name: "수다방", slideIndex: 7 },
	{ name: "ai-라운지", slideIndex: 4 },
	{ name: "음악-라운지", voice: true, slideIndex: 0 },
];

const yt = (id: string) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;

const TRACKS: TrackInfo[] = [
	{ title: 'I wish I had been midnight. "Justice" MV', artist: "ずっと真夜中でいいのに。", duration: 280, thumbnail: yt("7kUbX4DoZoc") },
	{ title: "Gurenge", artist: "LiSA", duration: 238, thumbnail: yt("MpYy6wwqxoo") },
	{ title: "아이돌 (Idol)", artist: "YOASOBI", duration: 213, thumbnail: yt("ZRtdQ81jPUQ") },
	{ title: "Night Dancer", artist: "imase", duration: 210, thumbnail: yt("kagoEGKHZvU") },
	{ title: "Lemon", artist: "米津玄師", duration: 255, thumbnail: yt("SX_ViT4Ra7k") },
	{ title: "Dynamite", artist: "BTS (방탄소년단)", duration: 199, thumbnail: yt("gdZLi9oWNZg") },
	{ title: "Pretender", artist: "Official髭男dism", duration: 330, thumbnail: yt("TQ8WlA2GXbk") },
	{ title: "Shape of You", artist: "Ed Sheeran", duration: 263, thumbnail: yt("JGwWNGJdvx8") },
];

const [JUSTICE, GURENGE, IDOL, NIGHT_DANCER, LEMON, DYNAMITE, PRETENDER, SHAPE] = TRACKS;

const COMMAND_MENTION = "whitespace-nowrap bg-discord-primary/15 px-1 rounded-sm font-semibold text-discord-light";

const formatDuration = (seconds: number) => {
	const minutes = Math.floor(seconds / 60);
	const remainingSeconds = seconds % 60;
	return `${minutes}:${remainingSeconds.toString().padStart(2, "0")}`;
};

export interface ShowcasePlayerSync {
	trackIdx: number;
	isPlaying: boolean;
	progressPct: number;
	liked: boolean;
	onSelectTrack: (index: number) => void;
	onTogglePlay: () => void;
	onStop: () => void;
	onToggleLike: () => void;
	onSeekPct?: (pct: number) => void;
}

function EqualizerBars({ playing }: { playing: boolean }) {
	return (
		<span
			aria-hidden
			className={cn(
				"inline-flex h-3 items-end gap-[2px] transition-opacity duration-base",
				playing ? "opacity-90" : "opacity-35",
			)}
		>
			<span className="h-[5px] w-[2px] rounded-full bg-discord-voice" />
			<span className="h-[10px] w-[2px] rounded-full bg-discord-voice" />
			<span className="h-[7px] w-[2px] rounded-full bg-discord-voice" />
		</span>
	);
}

function Container({ children }: { children: ReactNode }) {
	return (
		<div className="relative w-full max-w-lg overflow-hidden rounded-control bg-discord-embed py-3.5 pl-4 pr-3.5 shadow-sm">
			<span aria-hidden className="absolute inset-y-0 left-0 w-1 bg-primary-control" />
			<div className="space-y-2.5">{children}</div>
		</div>
	);
}

function Section({ children, thumbnail }: { children: ReactNode; thumbnail?: string }) {
	return (
		<div className="flex items-start gap-3">
			<div className="min-w-0 flex-1 space-y-1">{children}</div>
			{thumbnail ? (
				<div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-control-inner shadow-sm">
					<Image src={thumbnail} alt="" fill loading="eager" className="object-cover" sizes="64px" unoptimized />
				</div>
			) : null}
		</div>
	);
}

function Subtext({ children }: { children: ReactNode }) {
	return <p className="text-2xs leading-snug text-discord-text-muted">{children}</p>;
}

function Heading({ children }: { children: ReactNode }) {
	return <p className="text-sm font-bold leading-snug text-discord-text">{children}</p>;
}

function TrackTitle({ children }: { children: ReactNode }) {
	return <span className="underline decoration-discord-text/20 underline-offset-2">{children}</span>;
}

function Separator() {
	return <div className="h-px bg-discord-btn-active/70" />;
}

function Footer({ left, right }: { left: ReactNode; right?: string }) {
	return (
		<div className="flex items-center justify-between text-2xs text-discord-text-muted">
			<span className="inline-flex items-center gap-2">{left}</span>
			{right ? <span>{right}</span> : null}
		</div>
	);
}

function NodeMeta() {
	return (
		<>
			<span className="inline-flex items-center gap-1">
				<SiruIcon name="radioWave" size={12} />
				main
			</span>
			<span className="inline-flex items-center gap-1">
				<SiruIcon name="volumeUp" size={12} />
				100%
			</span>
		</>
	);
}

function DiscordButton({
	children,
	target,
	pressed,
	active,
	label,
	onClick,
	className,
}: {
	children: ReactNode;
	target?: boolean;
	pressed?: boolean;
	active?: boolean;
	label: string;
	onClick?: () => void;
	className?: string;
}) {
	return (
		<button
			type="button"
			data-target={target ? "" : undefined}
			aria-label={label}
			aria-pressed={active}
			onClick={onClick}
			className={cn(
				"flex min-h-11 min-w-11 cursor-pointer items-center justify-center gap-1.5 rounded-control-inner px-2.5 text-2xs font-semibold text-discord-text transition-[background-color,transform] duration-fast hover:bg-discord-btn-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-8 sm:min-h-8 sm:min-w-9",
				pressed || active
					? "bg-discord-btn-hover ring-1 ring-primary-control/60"
					: "bg-discord-btn-active",
				pressed && "scale-95",
				className,
			)}
		>
			{children}
		</button>
	);
}

function PlayResult({
	clicked,
	onViewQueue,
}: {
	clicked: boolean;
	onViewQueue: () => void;
}) {
	return (
		<Container>
			<Subtext>
				<span className="inline-flex items-center gap-1.5">
					<SiruIcon name="musicNote" size={12} />
					노래를 대기열 4번에 추가했어요.
				</span>
			</Subtext>
			<Section thumbnail={LEMON.thumbnail}>
				<Heading>
					<TrackTitle>{LEMON.title}</TrackTitle>
					<span className="ml-1.5 align-middle text-2xs font-medium tabular-nums text-discord-text-muted">
						({formatDuration(LEMON.duration)})
					</span>
				</Heading>
				<Subtext>
					<span className="inline-flex items-center gap-1">
						<SiruIcon name="cd" size={12} />
						{LEMON.artist}
					</span>{" "}
					<span className={COMMAND_MENTION}>@사용자</span>
				</Subtext>
				<Subtext>대기열 3곡 남음 · 12:36 재생 예정</Subtext>
			</Section>
			<div className="flex">
				<DiscordButton
					target
					pressed={clicked}
					label="대기열 보기"
					onClick={onViewQueue}
					className="px-3 max-sm:min-h-11"
				>
					<ListMusic size={12} aria-hidden />
					대기열 보기
				</DiscordButton>
			</div>
		</Container>
	);
}

export const NOW_PLAYING_TRACKS = [NIGHT_DANCER, PRETENDER, LEMON] as const;

function NowPlayingResult({
	clicked,
	playing,
	playerSync,
	onInteract,
}: {
	clicked: boolean;
	playing: boolean;
	playerSync?: ShowcasePlayerSync;
	onInteract?: () => void;
}) {
	const shouldReduce = useReducedMotion();
	const [localTrackIdx, setLocalTrackIdx] = useState(0);
	const [localPlaying, setLocalPlaying] = useState(true);
	const [repeatOn, setRepeatOn] = useState(false);
	const [localLiked, setLocalLiked] = useState(false);
	const [localElapsed, setLocalElapsed] = useState(0);

	useEffect(() => {
		if (playerSync) return;
		if (clicked) {
			setLocalTrackIdx(1);
			setLocalElapsed(0);
		} else {
			setLocalTrackIdx(0);
			setLocalElapsed(0);
		}
	}, [clicked, playerSync]);

	const trackIdx = playerSync
		? Math.min(Math.max(playerSync.trackIdx, 0), NOW_PLAYING_TRACKS.length - 1)
		: localTrackIdx;
	const userPlaying = playerSync ? playerSync.isPlaying : localPlaying;
	const liked = playerSync ? playerSync.liked : localLiked;
	const isPlaying = playing && userPlaying;

	useEffect(() => {
		if (playerSync || !isPlaying || shouldReduce) return undefined;
		const timer = setInterval(() => {
			setLocalElapsed((prev) => (prev + 1) % 30);
		}, 1000);
		return () => clearInterval(timer);
	}, [playerSync, isPlaying, shouldReduce]);

	const track = NOW_PLAYING_TRACKS[trackIdx];
	const position = playerSync
		? Math.round((Math.min(100, Math.max(0, playerSync.progressPct)) / 100) * track.duration)
		: Math.min(track.duration, (trackIdx === 0 ? 43 : 4) + localElapsed);
	const progressWidth = playerSync ? Math.min(100, Math.max(0, playerSync.progressPct)) : (position / track.duration) * 100;

	return (
		<Container>
			<div className="flex items-center justify-between gap-2">
				<Subtext>
					<span className={COMMAND_MENTION}>#음악-라운지</span> 에서 재생 중
				</Subtext>
				<EqualizerBars playing={isPlaying} />
			</div>
			<Section thumbnail={track.thumbnail}>
				<AnimatePresence mode="wait" initial={false}>
					<m.div
						key={track.title}
						initial={{ opacity: 0, y: 4 }}
						animate={{ opacity: 1, y: 0 }}
						exit={{ opacity: 0, y: -4 }}
						transition={{ duration: motionFast }}
						className="space-y-1"
					>
						<Heading>
							<TrackTitle>{track.title}</TrackTitle>
						</Heading>
						<Subtext>
							<span className="inline-flex items-center gap-1">
								<SiruIcon name="cd" size={12} />
								{track.artist}
							</span>{" "}
							<span className={COMMAND_MENTION}>@사용자</span>
						</Subtext>
						<div className="flex items-center gap-2 pt-0.5 text-2xs tabular-nums text-discord-text-muted">
							<span data-discord-elapsed>{formatDuration(position)}</span>
							<div className="h-1 flex-1 overflow-hidden rounded-full bg-discord-btn-active">
								<div
									className="h-full rounded-full bg-primary-control transition-[width] duration-fast"
									style={{ width: `${progressWidth}%` }}
								/>
							</div>
							<span>{formatDuration(track.duration)}</span>
						</div>
					</m.div>
				</AnimatePresence>
			</Section>
			<div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
				<DiscordButton
					label="Discord 이전 곡"
					onClick={() => {
						const prevIdx = (trackIdx + NOW_PLAYING_TRACKS.length - 1) % NOW_PLAYING_TRACKS.length;
						if (playerSync) playerSync.onSelectTrack(prevIdx);
						else {
							setLocalTrackIdx(prevIdx);
							setLocalElapsed(0);
							setLocalPlaying(true);
						}
						onInteract?.();
					}}
				>
					<SkipBack size={13} fill="currentColor" aria-hidden />
				</DiscordButton>
				<DiscordButton
					label={userPlaying ? "Discord 일시정지" : "Discord 재생"}
					active={!userPlaying}
					onClick={() => {
						if (playerSync) playerSync.onTogglePlay();
						else setLocalPlaying((p) => !p);
						onInteract?.();
					}}
				>
					{userPlaying ? (
						<Pause size={13} fill="currentColor" aria-hidden />
					) : (
						<Play size={13} fill="currentColor" aria-hidden />
					)}
				</DiscordButton>
				<DiscordButton
					target
					pressed={clicked}
					label="Discord 다음 곡"
					onClick={() => {
						const nextIdx = (trackIdx + 1) % NOW_PLAYING_TRACKS.length;
						if (playerSync) playerSync.onSelectTrack(nextIdx);
						else {
							setLocalTrackIdx(nextIdx);
							setLocalElapsed(0);
							setLocalPlaying(true);
						}
						onInteract?.();
					}}
				>
					<SkipForward size={13} fill="currentColor" aria-hidden />
				</DiscordButton>
				<DiscordButton
					label="Discord 정지"
					onClick={() => {
						if (playerSync) playerSync.onStop();
						else {
							setLocalPlaying(false);
							setLocalElapsed(0);
						}
						onInteract?.();
					}}
				>
					<Square size={12} fill="currentColor" aria-hidden />
				</DiscordButton>
				<DiscordButton
					label="Discord 반복"
					active={repeatOn}
					onClick={() => {
						setRepeatOn((r) => !r);
						onInteract?.();
					}}
				>
					<Repeat size={13} aria-hidden />
				</DiscordButton>
				<DiscordButton
					label="Discord 좋아요"
					active={liked}
					onClick={() => {
						if (playerSync) playerSync.onToggleLike();
						else setLocalLiked((l) => !l);
						onInteract?.();
					}}
				>
					<Heart size={13} className={cn(liked && "fill-primary-control text-primary-control")} aria-hidden />
				</DiscordButton>
			</div>
			<Separator />
			<Footer left={<NodeMeta />} right="다음 곡 3곡 대기 중" />
		</Container>
	);
}

function RecommendResult() {
	const picks = [IDOL, NIGHT_DANCER, PRETENDER, SHAPE];
	return (
		<Container>
			<Heading>추천곡 {picks.length}곡을 대기열에 추가했어요.</Heading>
			<Separator />
			<ol className="space-y-1">
				{picks.map((track, index) => (
					<li key={track.title} className="flex items-baseline gap-2 text-xs text-discord-text">
						<span className="w-3 shrink-0 text-2xs tabular-nums text-discord-text-muted">{index + 1}</span>
						<span className="min-w-0 flex-1 truncate font-semibold">{track.title}</span>
						<span className="hidden shrink-0 text-2xs text-discord-text-muted sm:inline">{track.artist}</span>
						<span className="shrink-0 text-2xs tabular-nums text-discord-text-muted">{formatDuration(track.duration)}</span>
					</li>
				))}
			</ol>
			<Footer left={<NodeMeta />} />
		</Container>
	);
}

function PlaylistResult() {
	const preview = [JUSTICE, GURENGE, DYNAMITE, LEMON];
	const total = preview.reduce((acc, track) => acc + track.duration, 0);
	return (
		<Container>
			<Section thumbnail={preview[0].thumbnail}>
				<Heading>
					<span className="inline-flex items-center gap-1.5">
						<SiruIcon name="scroll" size={14} />
						재생목록의 노래 12곡이 추가되었어요.
					</span>
				</Heading>
				<Subtext>
					<strong className="font-semibold text-discord-text">내 노래모음</strong> · 약 {Math.round((total * 3) / 60)}분
				</Subtext>
			</Section>
			<Separator />
			<div className="space-y-1">
				<Subtext>추가된 곡 미리보기</Subtext>
				{preview.map((track, index) => (
					<p key={track.title} className="flex items-baseline gap-1.5 text-xs leading-snug text-discord-text">
						<span className="shrink-0 rounded-sm bg-discord-btn-active px-1 text-2xs tabular-nums text-discord-text">
							#{index + 1}
						</span>
						<span className="min-w-0 flex-1 truncate font-medium">{track.title}</span>
						<span className="shrink-0 text-2xs tabular-nums text-discord-text-muted">{formatDuration(track.duration)}</span>
					</p>
				))}
				<Subtext>외 8곡</Subtext>
			</div>
			<Footer left={<NodeMeta />} />
		</Container>
	);
}

function QueueResult({ clicked, onInteract }: { clicked: boolean; onInteract?: () => void }) {
	const pages = [
		[GURENGE, IDOL, NIGHT_DANCER],
		[LEMON, DYNAMITE, PRETENDER],
	];
	const [page, setPage] = useState(0);

	useEffect(() => {
		setPage(clicked ? 1 : 0);
	}, [clicked]);

	return (
		<Container>
			<Heading>
				<span className="inline-flex items-center gap-1.5">
					<SiruIcon name="clipboard" size={14} />
					대기열 · 총 7곡
				</span>
			</Heading>
			<Subtext>
				지금 재생 중 · <strong className="font-semibold text-discord-text">{JUSTICE.title}</strong>
			</Subtext>
			<Separator />
			<AnimatePresence mode="wait" initial={false}>
				<m.ol
					key={page}
					initial={{ opacity: 0, x: 6 }}
					animate={{ opacity: 1, x: 0 }}
					exit={{ opacity: 0, x: -6 }}
					transition={{ duration: motionFast }}
					className="space-y-1"
				>
					{pages[page].map((track, index) => (
						<li key={track.title} className="flex items-baseline gap-2 text-xs text-discord-text">
							<span className="w-3 shrink-0 text-2xs tabular-nums text-discord-text-muted">
								{page * 3 + index + 1}
							</span>
							<span className="min-w-0 flex-1 truncate font-semibold">{track.title}</span>
							<span className="shrink-0 text-2xs tabular-nums text-discord-text-muted">{formatDuration(track.duration)}</span>
						</li>
					))}
				</m.ol>
			</AnimatePresence>
			<div className="flex items-center gap-2">
				<DiscordButton
					label="이전 대기열 페이지"
					onClick={() => {
						setPage((p) => (p === 0 ? 1 : 0));
						onInteract?.();
					}}
				>
					<ChevronLeft size={14} aria-hidden />
				</DiscordButton>
				<span className="text-2xs tabular-nums text-discord-text-muted">{page + 1} / 2</span>
				<DiscordButton
					target
					pressed={clicked}
					label="다음 대기열 페이지"
					onClick={() => {
						setPage((p) => (p === 1 ? 0 : 1));
						onInteract?.();
					}}
				>
					<ChevronRight size={14} aria-hidden />
				</DiscordButton>
			</div>
		</Container>
	);
}

function ChatResult() {
	return (
		<Container>
			<div className="inline-flex items-center gap-1.5 rounded-control-inner bg-discord-bg px-2 py-1 text-2xs font-semibold text-discord-text-muted">
				<Check size={12} className="text-discord-voice" aria-hidden />
				도구 실행 · 음악 검색 및 대기열 추가
			</div>
			<p className="text-sm leading-snug text-discord-text">
				비 오는 날 듣기 좋은 <strong className="font-semibold">{LEMON.title}</strong>
				<span className="text-discord-text-muted"> ({LEMON.artist})</span>를 대기열에 추가했어요.
			</p>
		</Container>
	);
}

function WeatherResult() {
	return (
		<Container>
			<div className="relative aspect-[960/320] w-full">
				<Image
					src="/images/demo-weather.png"
					alt="서울 현재 날씨 18도, 맑음, 체감 17도, 습도 45%"
					fill
					loading="eager"
					className="object-contain"
					sizes="(min-width: 1024px) 480px, 90vw"
					unoptimized
				/>
			</div>
			<Subtext>서울, 대한민국 · 지금 날씨</Subtext>
		</Container>
	);
}

function DiceResult({ clicked, onInteract }: { clicked: boolean; onInteract?: () => void }) {
	const [roll, setRoll] = useState<[number, number]>([3, 5]);

	useEffect(() => {
		setRoll(clicked ? [6, 4] : [3, 5]);
	}, [clicked]);

	const reroll = () => {
		const nextA = Math.floor(Math.random() * 6) + 1;
		const nextB = Math.floor(Math.random() * 6) + 1;
		setRoll([nextA, nextB]);
		onInteract?.();
	};

	const [a, b] = roll;
	return (
		<Container>
			<Subtext>
				<span className="inline-flex items-center gap-1.5">
					<SiruIcon name="dice" size={13} />
					주사위를 굴렸어요 (2d6)
				</span>
			</Subtext>
			<AnimatePresence mode="wait" initial={false}>
				<m.p
					key={`${a}-${b}`}
					initial={{ opacity: 0, y: 6, scale: 0.92 }}
					animate={{ opacity: 1, y: 0, scale: 1 }}
					exit={{ opacity: 0, y: -4 }}
					transition={{ duration: motionFast, ease: EASE_OUT }}
					className="text-2xl font-extrabold tabular-nums text-discord-text"
				>
					{a} + {b} = <span className="text-discord-light">{a + b}</span>
				</m.p>
			</AnimatePresence>
			<div className="flex">
				<DiscordButton target pressed={clicked} label="주사위 다시 굴리기" onClick={reroll} className="px-3">
					<SiruIcon name="dice" size={13} />
					다시 굴리기
				</DiscordButton>
			</div>
		</Container>
	);
}

function TextResult({ title, note }: { title: string; note: string }) {
	return (
		<Container>
			<Heading>{title}</Heading>
			<Subtext>{note}</Subtext>
		</Container>
	);
}

function commandResult(
	slide: SlideConfig,
	clicked: boolean,
	playing: boolean,
	playerSync?: ShowcasePlayerSync,
	onSelectSlide?: (index: number) => void,
	onInteract?: () => void,
): ReactNode {
	switch (slide.command) {
		case "/재생":
			return (
				<PlayResult
					clicked={clicked}
					onViewQueue={() => {
						onSelectSlide?.(3);
						onInteract?.();
					}}
				/>
			);
		case "/음악 추천":
			return <RecommendResult />;
		case "/플레이리스트 재생":
			return <PlaylistResult />;
		case "/대기열 목록":
			return <QueueResult clicked={clicked} onInteract={onInteract} />;
		case "@시루":
			return <ChatResult />;
		case "/날씨 지금":
			return <WeatherResult />;
		case "/주사위":
			return <DiceResult clicked={clicked} onInteract={onInteract} />;
		case "/tts 말하기":
			return <TextResult title="재생 중인 곡 위에 문장을 읽어드려요." note="“5분 뒤에 시작할게요”" />;
		case "/출석":
			return <TextResult title="출석 완료! 12일 연속 출석 중이에요." note="내일 다시 출석하면 스트릭이 이어져요." />;
		default:
			return <NowPlayingResult clicked={clicked} playing={playing} playerSync={playerSync} onInteract={onInteract} />;
	}
}

const PHASES = ["typing", "sent", "thinking", "reply"] as const;
type Phase = (typeof PHASES)[number];

const EASE_OUT = [0.23, 1, 0.32, 1] as const;
const EASE_IN_OUT = [0.77, 0, 0.175, 1] as const;
const TYPE_MS = 48;
const CURSOR_MOVE_S = 0.52;
const HOLD_AFTER_CLICK_MS = 2400;
const HOLD_NO_TARGET_MS = 3200;
const PRESS_MS = 160;

interface ExchangeProps {
	slide: SlideConfig;
	phase: Phase;
	clicked: boolean;
	playing: boolean;
	muted?: boolean;
	playerSync?: ShowcasePlayerSync;
	onSelectSlide?: (index: number) => void;
	onInteract?: () => void;
}

function Exchange({
	slide,
	phase,
	clicked,
	playing,
	muted = false,
	playerSync,
	onSelectSlide,
	onInteract,
}: ExchangeProps) {
	const reached = (target: Phase) => PHASES.indexOf(phase) >= PHASES.indexOf(target);
	const enter = muted ? false : { opacity: 0, y: 10 };
	return (
		<div
			data-current={muted ? undefined : ""}
			aria-hidden={muted}
			inert={muted}
			className={cn("space-y-3.5 transition-opacity duration-base", muted && "pointer-events-none opacity-45")}
		>
			{reached("sent") && (
				<m.div
					initial={enter}
					animate={{ opacity: 1, y: 0 }}
					transition={{ duration: motionFast, ease: EASE_OUT }}
					className="flex gap-3"
				>
					<div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-discord-btn-active text-xs font-bold text-discord-text">
						사
					</div>
					<div className="min-w-0">
						<div className="flex items-baseline gap-2">
							<span className="text-sm font-semibold text-discord-text">사용자</span>
							<span className="text-2xs text-discord-text-muted">오후 8:12</span>
						</div>
						<p className="mt-1 text-sm text-discord-text">
							<span className={COMMAND_MENTION}>{slide.command}</span>
							{slide.args && <span> {slide.args}</span>}
						</p>
					</div>
				</m.div>
			)}

			{reached("thinking") && (
				<m.div
					initial={enter}
					animate={{ opacity: 1, y: 0 }}
					transition={{ duration: motionFast, ease: EASE_OUT }}
					className="flex gap-3"
				>
					<div className="relative h-9 w-9 shrink-0 overflow-hidden rounded-full">
						<Image src={BOT_AVATAR} alt="시루" fill loading="eager" className="object-cover" sizes="36px" />
					</div>
					<div className="min-w-0 flex-1">
						<div className="mb-1.5 flex items-center gap-2">
							<span className="text-sm font-semibold text-discord-text">시루</span>
							<span className="rounded-sm bg-discord-primary px-1 py-0.5 text-2xs font-bold leading-none text-white">앱</span>
							<span className="text-2xs text-discord-text-muted">오후 8:12</span>
						</div>
						{phase === "thinking" ? (
							<p className="flex items-center gap-1.5 text-sm text-discord-text-muted">
								시루가 생각하는 중
								<span aria-hidden className="flex gap-0.5">
									{[0, 1, 2].map((dot) => (
										<span
											key={dot}
											className="h-1 w-1 rounded-full bg-discord-text-muted motion-safe:animate-pulse"
											style={{ animationDelay: `${dot * 180}ms` }}
										/>
									))}
								</span>
							</p>
						) : (
							<m.div
								initial={muted ? false : { opacity: 0, y: 8, scale: 0.985 }}
								animate={{ opacity: 1, y: 0, scale: 1 }}
								transition={{ duration: motionBase, ease: EASE_OUT }}
							>
								{commandResult(slide, clicked, playing && !muted, muted ? undefined : playerSync, onSelectSlide, onInteract)}
							</m.div>
						)}
					</div>
				</m.div>
			)}
		</div>
	);
}

interface CursorState {
	x: number;
	y: number;
	visible: boolean;
	pressed: boolean;
	tick: number;
}

interface DiscordCommandAnimationProps {
	activeSlide?: number;
	active?: boolean;
	compactSidebar?: boolean;
	hideSidebar?: boolean;
	showMembers?: boolean;
	playerSync?: ShowcasePlayerSync;
	scrollProgress?: MotionValue<number>;
	className?: string;
	onSelectSlide?: (index: number) => void;
	onUserInteract?: () => void;
	onDone?: () => void;
}

export function DiscordCommandAnimation({
	activeSlide = 0,
	active = true,
	compactSidebar = false,
	hideSidebar = false,
	showMembers = false,
	playerSync,
	scrollProgress,
	className,
	onSelectSlide,
	onUserInteract,
	onDone,
}: DiscordCommandAnimationProps) {
	const safeIndex = Math.min(Math.max(activeSlide, 0), slideConfigs.length - 1);
	const currentSlide = slideConfigs[safeIndex];
	const shouldReduce = useReducedMotion();
	const fullText = currentSlide.args ? `${currentSlide.command} ${currentSlide.args}` : currentSlide.command;

	const [slideTrail, setSlideTrail] = useState<{ current: number; previous: number | null }>({
		current: safeIndex,
		previous: safeIndex === 0 ? 1 : null,
	});
	if (slideTrail.current !== safeIndex) setSlideTrail({ current: safeIndex, previous: slideTrail.current });
	const previousIndex = slideTrail.current === safeIndex ? slideTrail.previous : slideTrail.current;
	const previousSlide = previousIndex === null ? null : slideConfigs[previousIndex];

	const initialSettledRef = useRef(true);
	const [phase, setPhase] = useState<Phase>("reply");
	const [typed, setTyped] = useState(fullText.length);
	const [focused, setFocused] = useState(false);
	const [clicked, setClicked] = useState(false);
	const [cursor, setCursor] = useState<CursorState>({ x: 0, y: 0, visible: false, pressed: false, tick: 0 });
	const cardRef = useRef<HTMLDivElement>(null);
	const composerRef = useRef<HTMLDivElement>(null);
	const onDoneRef = useRef(onDone);
	onDoneRef.current = onDone;

	const handleUserInteract = () => {
		setPhase("reply");
		setTyped(fullText.length);
		setFocused(false);
		setCursor((prev) => (prev.visible ? { ...prev, visible: false, pressed: false } : prev));
		onUserInteract?.();
	};

	useEffect(() => {
		if (!scrollProgress || shouldReduce) return undefined;
		const applyScrollProgress = (raw: number) => {
			const p = Math.min(1, Math.max(0, raw));
			setCursor((prev) => (prev.visible ? { ...prev, visible: false, pressed: false } : prev));
			if (p < 0.36) {
				const nextTyped = Math.max(1, Math.round((p / 0.36) * fullText.length));
				setPhase("typing");
				setFocused(true);
				setTyped(nextTyped);
				setClicked(false);
			} else if (p < 0.48) {
				setPhase("sent");
				setFocused(false);
				setTyped(fullText.length);
				setClicked(false);
			} else if (p < 0.58) {
				setPhase("thinking");
				setFocused(false);
				setTyped(fullText.length);
				setClicked(false);
			} else {
				setPhase("reply");
				setFocused(false);
				setTyped(fullText.length);
				setClicked(Boolean(currentSlide.hasTarget) && p >= 0.84);
			}
		};
		applyScrollProgress(scrollProgress.get());
		return scrollProgress.on("change", applyScrollProgress);
	}, [scrollProgress, safeIndex, fullText, currentSlide.hasTarget, shouldReduce]);

	useEffect(() => {
		if (scrollProgress && !shouldReduce) return undefined;
		if (!active) {
			setCursor((prev) => (prev.visible ? { ...prev, visible: false, pressed: false } : prev));
			return undefined;
		}
		const isInitialSettled = initialSettledRef.current;
		initialSettledRef.current = false;

		if (shouldReduce) {
			setPhase("reply");
			setTyped(fullText.length);
			setFocused(false);
			setClicked(false);
			return undefined;
		}

		const timers: ReturnType<typeof setTimeout>[] = [];
		const at = (ms: number, fn: () => void) => {
			timers.push(setTimeout(fn, ms));
		};

		const center = (el: Element | null | undefined) => {
			const card = cardRef.current;
			if (!card || !el) return null;
			const c = card.getBoundingClientRect();
			const r = el.getBoundingClientRect();
			const scaleX = card.offsetWidth > 0 ? c.width / card.offsetWidth : 1;
			const scaleY = card.offsetHeight > 0 ? c.height / card.offsetHeight : 1;
			return {
				x: (r.left - c.left + r.width / 2) / scaleX,
				y: (r.top - c.top + r.height / 2) / scaleY,
			};
		};
		const moveTo = (el: Element | null | undefined) => {
			const p = center(el);
			if (p) setCursor((prev) => ({ ...prev, ...p, visible: true }));
		};
		const click = () => {
			setCursor((prev) => ({ ...prev, pressed: true, tick: prev.tick + 1 }));
			at(PRESS_MS, () => setCursor((prev) => ({ ...prev, pressed: false })));
		};

		const card = cardRef.current;
		if (card) setCursor({ x: card.clientWidth - 40, y: card.clientHeight - 6, visible: false, pressed: false, tick: 0 });

		let t = 0;

		if (isInitialSettled) {
			setPhase("reply");
			setTyped(fullText.length);
			setFocused(false);
			setClicked(false);
			t = 900;
		} else {
			setPhase("typing");
			setTyped(0);
			setFocused(false);
			setClicked(false);

			t = 220;
			at(t, () => moveTo(composerRef.current));
			t += CURSOR_MOVE_S * 1000 + 100;
			at(t, () => {
				click();
				setFocused(true);
			});
			t += 260;

			for (let i = 1; i <= fullText.length; i += 1) {
				at(t + i * TYPE_MS, () => setTyped(i));
			}
			t += fullText.length * TYPE_MS + 320;

			at(t, () => {
				setPhase("sent");
				setFocused(false);
				setCursor((prev) => ({ ...prev, visible: false }));
			});
			t += 340;
			at(t, () => setPhase("thinking"));
			t += 620;
			at(t, () => setPhase("reply"));
			t += 680;
		}

		if (currentSlide.hasTarget) {
			at(t, () => moveTo(cardRef.current?.querySelector("[data-current] [data-target]")));
			t += CURSOR_MOVE_S * 1000 + 200;
			at(t, () => {
				click();
				setClicked(true);
			});
			t += HOLD_AFTER_CLICK_MS;
			at(t - 550, () => setCursor((prev) => ({ ...prev, visible: false })));
		} else {
			t += HOLD_NO_TARGET_MS;
		}
		at(t, () => onDoneRef.current?.());

		return () => timers.forEach(clearTimeout);
	}, [safeIndex, active, shouldReduce, fullText, currentSlide.hasTarget, scrollProgress]);

	const composing = phase === "typing";
	const showAutocomplete = composing && focused && typed > 0 && !shouldReduce;
	const commandLength = currentSlide.command.length;
	const typedCommand = fullText.slice(0, Math.min(typed, commandLength));
	const typedArgs = fullText.slice(commandLength, typed);

	return (
		<Card
			ref={cardRef}
			variant="raised"
			padding="none"
			className={cn(
				"relative flex flex-row gap-0 overflow-hidden border-0 bg-discord-bg font-sans shadow-md ring-1 ring-border-subtle",
				className,
			)}
		>
			{!hideSidebar && (
				<div
					className={cn(
						"hidden shrink-0 flex-col justify-between border-r border-discord-btn-active bg-discord-embed",
						compactSidebar ? "w-36 xl:flex" : "w-48 md:flex",
					)}
				>
				<div>
					<div className="flex h-11 shrink-0 items-center gap-2 border-b border-discord-btn-active px-3.5">
						<span className="relative h-5 w-5 shrink-0 overflow-hidden rounded-full">
							<Image src={BOT_AVATAR} alt="" fill loading="eager" className="object-cover" sizes="20px" />
						</span>
						<span className="truncate text-xs font-extrabold text-discord-text">시루 라운지</span>
					</div>

					<div className="space-y-0.5 p-2">
						{SIDEBAR_CHANNELS.map((ch) => {
							const isCurrent = ch.name === currentSlide.channel;
							return (
								<div key={ch.name} className="space-y-1">
									<button
										type="button"
										aria-pressed={isCurrent}
										aria-label={`${ch.name} 채널 예시 보기`}
										onClick={() => {
											onSelectSlide?.(ch.slideIndex);
											handleUserInteract();
										}}
										className={cn(
											"flex w-full cursor-pointer items-center gap-1.5 rounded-control-inner px-2 py-1.5 text-left text-xs font-semibold transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
											isCurrent
												? "bg-discord-btn-active text-discord-text"
												: "text-discord-text-muted hover:bg-discord-btn-active/50 hover:text-discord-text",
										)}
									>
										{ch.voice ? (
											<Volume2 size={13} className="shrink-0" aria-hidden />
										) : (
											<Hash size={13} className="shrink-0" aria-hidden />
										)}
										<span className="min-w-0 flex-1 truncate">{ch.name}</span>
									</button>
									{ch.voice && (
										<div className="flex items-center gap-1.5 pl-6 pr-2 text-2xs text-discord-text-muted">
											<span className="relative h-4 w-4 shrink-0 overflow-hidden rounded-full ring-1 ring-discord-voice">
												<Image src={BOT_AVATAR} alt="" fill loading="eager" className="object-cover" sizes="16px" />
											</span>
											<span className="truncate font-medium text-discord-text">시루</span>
											<span className="ml-auto rounded-sm bg-discord-primary px-1 py-px text-3xs font-bold text-white">
												앱
											</span>
										</div>
									)}
								</div>
							);
						})}
					</div>
				</div>

				<div className="border-t border-discord-btn-active px-3 py-2.5">
					<div className="flex items-center gap-1.5 text-2xs font-bold text-discord-voice">
						<span className="size-1.5 rounded-full bg-discord-voice" aria-hidden />
						<span>음성 연결됨</span>
					</div>
					<p className="mt-0.5 truncate text-2xs text-discord-text-muted">음악-라운지 · 시루 라운지</p>
				</div>
				</div>
			)}

			<div className="flex min-w-0 flex-1 flex-col">
				<div className="flex h-11 shrink-0 items-center gap-2 border-b border-discord-btn-active px-4">
					{currentSlide.voice ? (
						<Volume2 size={15} className="shrink-0 text-discord-text-muted" aria-hidden />
					) : (
						<Hash size={15} className="shrink-0 text-discord-text-muted" aria-hidden />
					)}
					<span className="truncate text-sm font-semibold text-discord-text">{currentSlide.channel}</span>
					{!compactSidebar && (
						<>
							<span className="hidden h-3.5 w-px bg-discord-btn-active sm:inline-block" aria-hidden />
							<span className="hidden truncate text-xs text-discord-text-muted sm:inline">{currentSlide.topic}</span>
						</>
					)}
				</div>

				<div className="flex min-h-0 flex-1 flex-col overflow-hidden">
					<div className="flex shrink-0 items-start gap-3 px-4 pt-4 sm:px-5">
						<span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-discord-btn-active text-discord-text">
							{currentSlide.voice ? <Volume2 size={20} aria-hidden /> : <Hash size={20} aria-hidden />}
						</span>
						<div className="min-w-0">
							<p className="truncate text-base font-extrabold text-discord-text">{currentSlide.channel}</p>
							<p className="truncate text-xs text-discord-text-muted">{currentSlide.topic}</p>
						</div>
					</div>
					<div className="mt-auto flex min-h-0 flex-col justify-end gap-3 overflow-hidden p-3 [mask-image:linear-gradient(to_bottom,transparent_0%,black_8%,black_100%)] sm:gap-3.5 sm:px-5">
						{previousSlide && (
							<Exchange
								key={`prev-${previousIndex}`}
								slide={previousSlide}
								phase="reply"
								clicked
								playing={false}
								muted
							/>
						)}
						<Exchange
							key={`current-${safeIndex}`}
							slide={currentSlide}
							phase={phase}
							clicked={clicked}
							playing={active}
							playerSync={playerSync}
							onSelectSlide={onSelectSlide}
							onInteract={handleUserInteract}
						/>
					</div>
				</div>

				<div className="relative border-t border-discord-btn-active p-3 sm:px-4">
					<AnimatePresence>
						{showAutocomplete && (
							<m.div
								initial={{ opacity: 0, y: 8, scale: 0.98 }}
								animate={{ opacity: 1, y: 0, scale: 1 }}
								exit={{ opacity: 0, y: 6, scale: 0.98 }}
								transition={{ duration: motionFast, ease: EASE_OUT }}
								className="absolute inset-x-3 bottom-[calc(100%+0.35rem)] z-10 rounded-control border border-discord-btn-active bg-discord-embed p-2 shadow-lg sm:inset-x-4"
							>
								<div className="flex items-center gap-2.5 rounded-control-inner bg-discord-btn-active/75 px-2.5 py-2">
									<span className="relative h-6 w-6 shrink-0 overflow-hidden rounded-full">
										<Image src={BOT_AVATAR} alt="" fill loading="eager" className="object-cover" sizes="24px" />
									</span>
									<div className="min-w-0 flex-1">
										<p className="truncate text-xs font-bold text-discord-text">
											{currentSlide.command}
											{currentSlide.args ? (
												<span className="ml-1.5 font-medium text-discord-text-muted">{currentSlide.args}</span>
											) : null}
										</p>
										<p className="truncate text-2xs text-discord-text-muted">{currentSlide.hint}</p>
									</div>
									<span className="shrink-0 text-2xs font-semibold text-discord-text-muted">시루</span>
								</div>
							</m.div>
						)}
					</AnimatePresence>

					<div
						ref={composerRef}
						className={cn(
							"flex min-h-10 items-center rounded-control bg-discord-embed px-3 py-2 text-sm text-discord-text transition-shadow duration-fast",
							focused && "ring-1 ring-discord-primary",
						)}
					>
						{composing && typed > 0 ? (
							<span className="min-w-0 truncate">
								<span className={COMMAND_MENTION}>{typedCommand}</span>
								{typedArgs}
							</span>
						) : (
							<span className="text-discord-text-muted">#{currentSlide.channel}에 메시지 보내기</span>
						)}
						{focused && composing && (
							<span aria-hidden className="ml-px h-4 w-0.5 shrink-0 bg-discord-text motion-safe:animate-pulse" />
						)}
					</div>
				</div>

				<div className="flex items-center gap-1 overflow-x-auto border-t border-discord-btn-active px-3 py-2 sm:px-4">
					{QUICK_COMMANDS.map((chip) => (
						<button
							key={chip.label}
							type="button"
							onClick={() => {
								onSelectSlide?.(chip.slide);
								handleUserInteract();
							}}
							className={cn(
								"shrink-0 cursor-pointer rounded-full px-2.5 py-1 text-2xs font-semibold transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
								safeIndex === chip.slide
									? "bg-discord-primary/20 text-discord-light ring-1 ring-discord-primary/40"
									: "bg-discord-btn-active text-discord-text hover:bg-discord-btn-hover",
							)}
						>
							{chip.label}
						</button>
					))}
					<span className="ml-auto flex size-7 shrink-0 items-center justify-center rounded-full bg-discord-btn-active text-discord-text" aria-hidden>
						<Volume2 size={12} />
					</span>
				</div>
			</div>

			{showMembers && (
				<aside className="hidden w-40 shrink-0 flex-col gap-3 overflow-hidden border-l border-discord-btn-active bg-discord-embed p-3 lg:flex">
					{MEMBER_GROUPS.map((group) => (
						<div key={group.name}>
							<p className="mb-1 px-1 text-2xs font-bold uppercase tracking-wide text-discord-text-muted">{group.name} · {group.members.length}</p>
							<ul className="space-y-0.5">
								{group.members.map((member) => (
									<li key={member.name} className="flex items-center gap-2 rounded-control-inner px-1 py-1">
										<span className="relative shrink-0">
											<span className="flex size-6 items-center justify-center rounded-full bg-discord-btn-active text-3xs font-bold text-discord-text">
												{member.name.slice(0, 1)}
											</span>
											<span className={cn("absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full ring-2 ring-discord-embed", MEMBER_STATUS[member.status])} aria-hidden />
										</span>
										<span className={cn("min-w-0 flex-1 truncate text-xs font-semibold", member.status === "offline" ? "text-discord-text-muted" : "text-discord-text")}>{member.name}</span>
										{member.role && <span className="shrink-0 rounded-sm bg-discord-btn-active px-1 py-px text-3xs font-bold text-discord-text-muted">{member.role}</span>}
									</li>
								))}
							</ul>
						</div>
					))}
				</aside>
			)}

			<m.div
				aria-hidden
				className="pointer-events-none absolute top-0 left-0 z-20"
				initial={false}
				animate={{ x: cursor.x, y: cursor.y, opacity: cursor.visible ? 1 : 0 }}
				transition={{
					x: { duration: CURSOR_MOVE_S, ease: EASE_IN_OUT },
					y: { duration: CURSOR_MOVE_S, ease: EASE_IN_OUT },
					opacity: { duration: motionFast },
				}}
			>
				<m.span
					key={cursor.tick}
					className="absolute -top-4 -left-4 h-8 w-8 rounded-full border-2 border-primary-control"
					initial={{ scale: 0.4, opacity: cursor.tick === 0 ? 0 : 1 }}
					animate={{ scale: 1.7, opacity: 0 }}
					transition={{ duration: motionSlow, ease: EASE_OUT }}
				/>
				<m.span
					className="absolute -top-3.5 -left-3.5 h-7 w-7 rounded-full border-2 border-foreground/85 bg-foreground/15 shadow-md"
					animate={{ scale: cursor.pressed ? 0.78 : 1 }}
					transition={{ duration: motionFast, ease: EASE_OUT }}
				/>
			</m.div>
		</Card>
	);
}
