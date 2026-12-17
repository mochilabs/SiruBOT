"use client";

import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { useInView } from "react-intersection-observer";
import Image from "next/image";
import { AnimatePresence, m, useReducedMotion } from "framer-motion";
import { Check, Lock, Plus, Ticket, Volume2 } from "lucide-react";

import { motionBase, motionFast } from "@/components/motion/durations";
import { M3_EASE } from "@/components/motion/tokens";
import { SIRU_ASSETS } from "@/lib/brand-assets";
import { cn } from "@/lib/utils";

const TABS = [
	{ key: "roles", label: "역할 패널" },
	{ key: "ticket", label: "티켓" },
	{ key: "voice", label: "임시 음성 채널" }
] as const;

export type TabKey = (typeof TABS)[number]["key"];

function MockButton({
	children,
	pressed,
	onClick,
}: {
	children: React.ReactNode;
	pressed?: boolean;
	onClick?: () => void;
}) {
	return (
		<button
			type="button"
			aria-pressed={pressed}
			onClick={onClick}
			className={cn(
				"inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-control px-3 py-1.5 text-xs font-semibold transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-sm:min-h-11",
				pressed ? "bg-primary-control text-primary-control-text" : "bg-discord-btn-active text-discord-text hover:bg-discord-btn-hover",
			)}
		>
			{children}
		</button>
	);
}

function BotMessage({ children }: { children: React.ReactNode }) {
	return (
		<div className="flex gap-2.5">
			<div className="relative h-8 w-8 shrink-0 overflow-hidden rounded-full">
				<Image src={SIRU_ASSETS.avatar} alt="시루" fill loading="eager" className="object-cover" sizes="32px" />
			</div>
			<div className="flex min-w-0 flex-1 flex-col gap-2">
				<div className="flex items-center gap-2">
					<span className="text-sm font-semibold text-discord-text">시루</span>
					<span className="rounded-sm bg-discord-primary px-1 py-0.5 text-2xs font-bold leading-none text-white">앱</span>
					<span className="text-2xs text-discord-text-muted">오후 8:12</span>
				</div>
				{children}
			</div>
		</div>
	);
}

function RolesPanel({
	selectedRoles,
	onToggleRole,
}: {
	selectedRoles: number[];
	onToggleRole: (index: number) => void;
}) {
	const roles = ["게임", "음악", "공지 알림"];
	return (
		<BotMessage>
			<div className="space-y-0.5">
				<p className="text-sm font-bold text-discord-text">역할을 골라주세요</p>
				<p className="text-xs text-discord-text-muted">버튼을 누르면 역할이 지급되고, 다시 누르면 해제돼요.</p>
			</div>
			<div className="flex flex-wrap gap-2">
				{roles.map((role, index) => {
					const pressed = selectedRoles.includes(index);
					return (
						<MockButton key={role} pressed={pressed} onClick={() => onToggleRole(index)}>
							{pressed && <Check size={12} aria-hidden />}
							{role}
						</MockButton>
					);
				})}
			</div>
			<p className={cn("text-2xs text-discord-text-muted transition-opacity duration-base", selectedRoles.length > 0 ? "opacity-100" : "opacity-0")}>
				역할 {selectedRoles.length}개를 가지고 있어요. (나에게만 보이는 메시지)
			</p>
		</BotMessage>
	);
}

function TicketPanel({
	opened,
	onToggleTicket,
}: {
	opened: boolean;
	onToggleTicket: () => void;
}) {
	return (
		<BotMessage>
			<div className="space-y-0.5">
				<p className="text-sm font-bold text-discord-text">문의가 있나요?</p>
				<p className="text-xs text-discord-text-muted">버튼을 누르면 운영진과 나만 볼 수 있는 문의 채널이 열려요.</p>
			</div>
			<div>
				<MockButton pressed={opened} onClick={onToggleTicket}>
					<Ticket size={13} aria-hidden />
					{opened ? "티켓 열림" : "티켓 열기"}
				</MockButton>
			</div>
			<m.div
				initial={false}
				animate={opened ? { opacity: 1, y: 0 } : { opacity: 0, y: 6 }}
				transition={{ duration: motionBase, ease: M3_EASE.effectsDefault }}
				className="space-y-0.5 border-l-2 border-discord-primary pl-2.5 text-xs text-discord-text"
			>
				<p className="flex items-center gap-1.5 font-semibold">
					<Lock size={12} aria-hidden className="text-discord-text-muted" />
					티켓 #0012
				</p>
				<p className="text-discord-text-muted">신청자 @서름 · 담당자 미배정</p>
			</m.div>
		</BotMessage>
	);
}

function VoicePanel({ step }: { step: number }) {
	return (
		<div className="space-y-2 text-xs text-discord-text">
			<p className="text-2xs font-bold text-discord-text-muted">음성 채널</p>
			<div className="flex items-center gap-2 rounded-control px-2 py-1.5">
				<Plus size={14} aria-hidden className="text-discord-text-muted" />
				<span className="font-medium">방 만들기</span>
				{step === 0 && <span className="ml-auto text-2xs text-discord-text-muted">여기에 들어가 보세요</span>}
			</div>
			<m.div
				initial={false}
				animate={step >= 1 ? { opacity: 1, height: "auto" } : { opacity: 0, height: 0 }}
				transition={{ duration: motionBase, ease: M3_EASE.effectsDefault }}
				className="overflow-hidden"
			>
				<div className="flex items-center gap-2 rounded-control bg-discord-btn-active px-2 py-1.5">
					<Volume2 size={14} aria-hidden className="text-discord-text-muted" />
					<span className="font-medium">서름님의 방</span>
					<span className="ml-auto text-2xs font-semibold text-discord-text">1명</span>
				</div>
			</m.div>
			<p className={cn("pt-1 text-2xs text-discord-text-muted transition-opacity duration-base", step >= 2 ? "opacity-100" : "opacity-0")}>
				모두 나가면 잠시 뒤 방이 자동으로 사라져요.
			</p>
		</div>
	);
}

export function ServerOpsPreview({ tab: controlledTab }: { tab?: TabKey }) {
	const shouldReduce = useReducedMotion();
	const { ref, inView } = useInView({ threshold: 0.3 });
	const [tab, setTab] = useState<TabKey>(controlledTab ?? "roles");
	const [step, setStep] = useState(0);
	const [manual, setManual] = useState(controlledTab !== undefined);
	const [customRoles, setCustomRoles] = useState<number[] | null>(null);
	const [customTicket, setCustomTicket] = useState<boolean | null>(null);
	const tabListRef = useRef<HTMLDivElement>(null);

	useEffect(() => {
		if (controlledTab) setTab(controlledTab);
	}, [controlledTab]);

	const autoRoles = step >= 2 ? [0, 1] : step >= 1 ? [1] : [];
	const selectedRoles = customRoles ?? autoRoles;
	const ticketOpened = customTicket ?? step >= 2;

	const toggleRole = (idx: number) => {
		setManual(true);
		setCustomRoles((prev) => {
			const base = prev ?? autoRoles;
			return base.includes(idx) ? base.filter((i) => i !== idx) : [...base, idx];
		});
	};

	const toggleTicket = () => {
		setManual(true);
		setCustomTicket((prev) => !(prev ?? step >= 2));
	};

	const handleTabKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
		const idx = TABS.findIndex((t) => t.key === tab);
		const last = TABS.length - 1;
		const next =
			event.key === "ArrowRight"
				? (idx + 1) % TABS.length
				: event.key === "ArrowLeft"
					? (idx + last) % TABS.length
					: event.key === "Home"
						? 0
						: event.key === "End"
							? last
							: null;
		if (next === null) return;
		event.preventDefault();
		setManual(true);
		setTab(TABS[next].key);
		(tabListRef.current?.children[next] as HTMLElement | undefined)?.focus();
	};

	useEffect(() => {
		if (!inView) return undefined;
		if (shouldReduce) {
			setStep(2);
			return undefined;
		}
		setStep(0);
		const timers = [setTimeout(() => setStep(1), 900), setTimeout(() => setStep(2), 1900)];
		if (!manual) {
			timers.push(
				setTimeout(() => {
					setTab((prev) => TABS[(TABS.findIndex((t) => t.key === prev) + 1) % TABS.length].key);
				}, 4800)
			);
		}
		return () => timers.forEach(clearTimeout);
	}, [inView, tab, manual, shouldReduce]);

	return (
		<div ref={ref} className="overflow-hidden rounded-card bg-discord-embed ring-1 ring-border-subtle">
			<div
				ref={tabListRef}
				role="tablist"
				aria-label="서버 운영 기능"
				onKeyDown={handleTabKeyDown}
				className="flex gap-1 border-b border-discord-btn-active px-2 py-2"
			>
				{TABS.map((item) => (
					<button
						key={item.key}
						id={`server-ops-tab-${item.key}`}
						type="button"
						role="tab"
						aria-selected={tab === item.key}
						aria-controls="server-ops-tabpanel"
						tabIndex={tab === item.key ? 0 : -1}
						onClick={() => {
							setManual(true);
							setTab(item.key);
						}}
						className={cn(
							"min-h-9 cursor-pointer rounded-control px-3 py-1 text-xs font-semibold transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-sm:min-h-11 max-sm:min-w-11",
							tab === item.key ? "bg-discord-btn-active text-discord-text" : "text-discord-text-muted hover:text-discord-text"
						)}
					>
						{item.label}
					</button>
				))}
			</div>
			<div
				id="server-ops-tabpanel"
				role="tabpanel"
				aria-labelledby={`server-ops-tab-${tab}`}
				className="relative min-h-48 px-4 py-4 sm:min-h-44"
			>
				<AnimatePresence mode="wait" initial={false}>
					<m.div
						key={tab}
						initial={shouldReduce ? false : { opacity: 0, clipPath: "inset(0 0 100% 0)" }}
						animate={{ opacity: 1, clipPath: "inset(0 0 0% 0)" }}
						exit={shouldReduce ? undefined : { opacity: 0, transition: { duration: motionFast } }}
						transition={{ duration: motionBase, ease: M3_EASE.effectsDefault }}
					>
						{tab === "roles" && <RolesPanel selectedRoles={selectedRoles} onToggleRole={toggleRole} />}
						{tab === "ticket" && <TicketPanel opened={ticketOpened} onToggleTicket={toggleTicket} />}
						{tab === "voice" && <VoicePanel step={step} />}
					</m.div>
				</AnimatePresence>
			</div>
		</div>
	);
}
