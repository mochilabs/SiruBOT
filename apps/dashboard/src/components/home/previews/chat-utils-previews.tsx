"use client";

import { type ReactNode, useEffect, useState } from "react";
import { useInView } from "react-intersection-observer";
import Image from "next/image";
import { AnimatePresence, m, useReducedMotion } from "framer-motion";
import { ChevronDown, CornerUpRight, Hash, RefreshCw, Sparkles } from "lucide-react";

import { motionFast } from "@/components/motion/durations";
import { M3_EASE } from "@/components/motion/tokens";
import { SIRU_ASSETS } from "@/lib/brand-assets";

const CYCLE_MS = 3600;

function useCycle(length: number) {
	const reduceMotion = useReducedMotion();
	const { ref, inView } = useInView({ threshold: 0.3 });
	const [index, setIndex] = useState(0);
	useEffect(() => {
		if (!inView || reduceMotion) return undefined;
		const timer = setInterval(() => setIndex((current) => (current + 1) % length), CYCLE_MS);
		return () => clearInterval(timer);
	}, [inView, reduceMotion, length]);
	return { ref, index };
}

function Frame({ channel, children }: { channel: string; children: ReactNode }) {
	return (
		<div className="overflow-hidden rounded-card border border-border-subtle bg-discord-embed shadow-md">
			<div className="flex items-center gap-2 border-b border-discord-btn-active px-4 py-2.5">
				<Hash size={14} className="text-discord-text-muted" aria-hidden />
				<span className="text-xs font-semibold text-discord-text">{channel}</span>
			</div>
			<div className="min-h-[19rem] space-y-4 p-4">{children}</div>
		</div>
	);
}

function Message({ author, bot, children }: { author: string; bot?: boolean; children: ReactNode }) {
	return (
		<div className="flex gap-2.5">
			{bot ? (
				<div className="relative h-9 w-9 shrink-0 overflow-hidden rounded-full">
					<Image src={SIRU_ASSETS.avatar} alt="" fill sizes="36px" className="object-cover" />
				</div>
			) : (
				<div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-discord-btn-active text-xs font-bold text-discord-text">
					{author.slice(0, 1)}
				</div>
			)}
			<div className="min-w-0 flex-1">
				<p className="flex items-center gap-2">
					<span className="text-sm font-semibold text-discord-text">{author}</span>
					{bot && <span className="rounded-sm bg-discord-primary px-1 py-0.5 text-2xs font-bold leading-none text-white">앱</span>}
					<span className="text-2xs text-discord-text-muted">오후 9:12</span>
				</p>
				<div className="mt-1 text-sm text-discord-text">{children}</div>
			</div>
		</div>
	);
}

function Swap({ id, children }: { id: string | number; children: ReactNode }) {
	return (
		<AnimatePresence mode="wait" initial={false}>
			<m.div key={id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: motionFast, ease: M3_EASE.effectsFast }}>
				{children}
			</m.div>
		</AnimatePresence>
	);
}

const LINKS = [
	{ site: "X 게시물", url: "https://x.com/sirubot/status/18…", author: "시루봇 @sirubot", text: "오늘 밤 라이브 플레이리스트 공개! 듣고 싶은 곡 남겨 주세요." },
	{ site: "Instagram 게시물", url: "https://instagram.com/p/C9…", author: "siru.daily", text: "주말 캠핑에서 들은 노래 모음 🎧" },
	{ site: "Pixiv 작품", url: "https://pixiv.net/artworks/12…", author: "시루 그림", text: "헤드폰 낀 시루 일러스트" },
] as const;

export function LinkEmbedPreview() {
	const { ref, index } = useCycle(LINKS.length);
	const link = LINKS[index];
	return (
		<div ref={ref}>
			<Frame channel="잡담">
				<Swap id={index}>
					<div className="space-y-4">
						<Message author="서름">
							<span className="break-all text-discord-light underline">{link.url}</span>
						</Message>
						<Message author="시루" bot>
							<div className="relative mt-1 max-w-sm overflow-hidden rounded-control bg-discord-bg p-3 pl-4">
								<span aria-hidden className="absolute inset-y-0 left-0 w-1 bg-discord-primary" />
								<p className="text-2xs font-bold text-discord-text-muted">{link.site}</p>
								<p className="mt-1 text-sm font-semibold text-discord-text">{link.author}</p>
								<p className="mt-1 text-sm text-discord-text">{link.text}</p>
								<div className="relative mt-3 aspect-video overflow-hidden rounded-control bg-discord-btn-active">
									<Image src={SIRU_ASSETS.peeking} alt="" fill sizes="320px" className="object-contain" />
								</div>
							</div>
						</Message>
					</div>
				</Swap>
			</Frame>
		</div>
	);
}

const EMOJI_PROMPTS = [
	{ prompt: "Russian blue cat", set: "blue" },
	{ prompt: "치즈 고양이", set: "cheese" },
] as const;
const CANDIDATES = [1, 2, 3, 4] as const;

export function EmojiMakerPreview() {
	const reduceMotion = useReducedMotion();
	const { ref, index } = useCycle(EMOJI_PROMPTS.length);
	const emoji = EMOJI_PROMPTS[index];
	return (
		<div ref={ref}>
			<Frame channel="이모지-공방">
				<div>
					<p className="mb-1 flex items-center gap-1.5 pl-11 text-2xs text-discord-text-muted">
						<CornerUpRight size={12} className="shrink-0" aria-hidden />
						<span className="font-semibold text-discord-text">서름</span>님이
						<span className="font-medium text-discord-light">/이모지만들기</span>(을)를 사용함
					</p>
					<Message author="시루" bot>
						<div className="mt-1 max-w-md rounded-control border-l-4 border-primary-control bg-discord-bg p-3">
							<p className="flex items-center gap-1.5 text-sm font-bold text-discord-text">
								<Sparkles size={15} className="text-primary-text" aria-hidden />
								이모지 만들기
							</p>
							<Swap id={index}>
								<p className="mt-2 border-l-2 border-discord-btn-active pl-2 text-xs text-discord-text-muted">{emoji.prompt}</p>
								<div className="mt-3 grid max-w-[16rem] grid-cols-2 gap-1.5">
									{CANDIDATES.map((candidate, order) => (
										<m.div
											key={candidate}
											className="relative aspect-square overflow-hidden rounded-sm bg-discord-embed"
											initial={reduceMotion ? false : { opacity: 0, scale: 0.9 }}
											animate={{ opacity: 1, scale: 1 }}
											transition={{ duration: motionFast, delay: 0.15 + order * 0.12, ease: M3_EASE.effectsFast }}
										>
											<Image src={`/images/emoji-samples/${emoji.set}-${candidate}.svg`} alt="" fill unoptimized className="object-contain p-2 [image-rendering:pixelated]" />
										</m.div>
									))}
								</div>
							</Swap>
						</div>
						<div className="mt-2 flex max-w-md items-center justify-between rounded-control bg-discord-bg px-3 py-2.5 text-sm text-discord-text-muted">
							서버 이모지로 등록할 후보를 골라요
							<ChevronDown size={16} aria-hidden />
						</div>
						<span className="mt-2 inline-flex items-center gap-1.5 rounded-sm bg-discord-btn-active px-3 py-1.5 text-sm font-semibold text-discord-text">
							<RefreshCw size={14} aria-hidden />
							다시 그리기
						</span>
					</Message>
				</div>
			</Frame>
		</div>
	);
}

const PROFILES = [
	{ nickname: "시루", bio: "음악 틀어주는 시루예요", banner: "bg-primary-control/50" },
	{ nickname: "DJ 시루", bio: "오늘 밤 디제잉 담당", banner: "bg-discord-primary/60" },
	{ nickname: "시루 매니저", bio: "서버 운영을 돕고 있어요", banner: "bg-success/40" },
] as const;

const MEMBER_GROUPS = [
	{ name: "관리자", members: [{ name: "서름", tone: "text-primary-text" }] },
	{ name: "온라인", members: [{ name: "당면", tone: "text-discord-text" }, { name: "모찌", tone: "text-discord-text" }, { name: "콩떡", tone: "text-discord-text" }, { name: "하루", tone: "text-discord-text" }] },
] as const;

function MemberRow({ name, tone }: { name: string; tone: string }) {
	return (
		<li className="flex items-center gap-2 rounded-sm px-2 py-1">
			<span className="relative flex size-7 shrink-0 items-center justify-center rounded-full bg-discord-btn-active text-2xs font-bold text-discord-text">
				{name.slice(0, 1)}
				<span className="absolute -bottom-0.5 -right-0.5 size-2.5 rounded-full bg-success ring-2 ring-discord-bg" />
			</span>
			<span className={`truncate text-sm font-medium ${tone}`}>{name}</span>
		</li>
	);
}

export function BotProfilePreview() {
	const { ref, index } = useCycle(PROFILES.length);
	const profile = PROFILES[index];
	return (
		<div ref={ref}>
			<Frame channel="음악-라운지">
				<div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-[minmax(0,1fr)_11rem]">
					<div className="overflow-hidden rounded-card bg-discord-bg shadow-md">
						<div className={`h-16 transition-colors duration-slow ${profile.banner}`} />
						<div className="px-4 pb-4">
							<div className="relative -mt-8 size-16 overflow-hidden rounded-full ring-[5px] ring-discord-bg">
								<Image src={SIRU_ASSETS.avatar} alt="" fill sizes="64px" className="object-cover" />
							</div>
							<Swap id={index}>
								<p className="mt-2 text-lg font-bold text-discord-text">{profile.nickname}</p>
								<p className="text-xs text-discord-text-muted">sirubot · 앱</p>
								<p className="mt-3 border-t border-discord-btn-active pt-3 text-sm text-discord-text">{profile.bio}</p>
							</Swap>
							<p className="mt-3 text-2xs font-bold text-discord-text-muted">역할</p>
							<div className="mt-1.5 flex flex-wrap gap-1">
								{["DJ", "봇", "음악"].map((role) => (
									<span key={role} className="flex items-center gap-1 rounded-sm bg-discord-btn-active px-1.5 py-0.5 text-2xs font-semibold text-discord-text">
										<span className="size-2 rounded-full bg-primary-control" />
										{role}
									</span>
								))}
							</div>
						</div>
					</div>
					<div className="rounded-control bg-discord-bg/60 py-2">
						<p className="px-3 pb-1 text-2xs font-bold text-discord-text-muted">봇 — 1</p>
						<ul className="px-1">
							<li className="flex items-center gap-2 rounded-sm bg-discord-btn-active px-2 py-1">
								<span className="relative size-7 shrink-0 overflow-hidden rounded-full">
									<Image src={SIRU_ASSETS.avatar} alt="" fill sizes="28px" className="object-cover" />
								</span>
								<Swap id={index}>
									<span className="block truncate text-sm font-semibold text-discord-text">{profile.nickname}</span>
								</Swap>
								<span className="ml-auto shrink-0 rounded-sm bg-discord-primary px-1 py-0.5 text-2xs font-bold leading-none text-white">앱</span>
							</li>
						</ul>
						{MEMBER_GROUPS.map((group) => (
							<div key={group.name} className="mt-2 max-sm:hidden">
								<p className="px-3 pb-1 text-2xs font-bold text-discord-text-muted">
									{group.name} — {group.members.length}
								</p>
								<ul className="px-1">
									{group.members.map((member) => (
										<MemberRow key={member.name} name={member.name} tone={member.tone} />
									))}
								</ul>
							</div>
						))}
					</div>
				</div>
			</Frame>
		</div>
	);
}
