"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type OnboardingIntentId, sanitizeIntents } from "@sirubot/utils/onboarding";
import { ArrowLeft } from "lucide-react";

import { ErrorPanel } from "@/components/error-panel";
import { type SlideDirection,SlideSwap } from "@/components/motion/primitives";
import { NavbarContextPortal } from "@/components/navbar/navbar-slots";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useServerOnboarding } from "@/hooks/use-server-onboarding";
import { useServerSummary } from "@/hooks/use-server-summary";
import { notifyApiError } from "@/lib/notify";
import { cn } from "@/lib/utils";

import { getOnboardingProgress } from "../onboarding-progress";

import { BotWaitStep } from "./bot-wait-step";
import { DoneStep } from "./done-step";
import { IntentSetupStep } from "./intent-setup-step";
import { IntentStep } from "./intent-step";
import { StepActionBar } from "./step-action-bar";
import { StepDots } from "./step-dots";

export const BOT_WAIT_LIMIT_MS = 15_000;

export type Stage = { kind: "wait" } | { kind: "intents" } | { kind: "setup"; index: number } | { kind: "done" };

function stageKey(stage: Stage): string {
	return stage.kind === "setup" ? `setup-${stage.index}` : stage.kind;
}

/** The bot-wait stage resolves by itself, so going back stops at the intent picker. */
export function previousStage(stage: Stage, intentCount: number): Stage | null {
	if (stage.kind === "setup") return stage.index > 0 ? { kind: "setup", index: stage.index - 1 } : { kind: "intents" };
	if (stage.kind === "done") return intentCount > 0 ? { kind: "setup", index: intentCount - 1 } : { kind: "intents" };
	return null;
}

interface OnboardingFlowProps {
	guildId: string;
	/** Raw `?for=` value; only a hint for the preselection. */
	initialFor: string | null;
	switcher: React.ReactNode;
}

export function OnboardingFlow({ guildId, initialFor, switcher }: OnboardingFlowProps) {
	const [stage, setStage] = useState<Stage>({ kind: "wait" });
	const [direction, setDirection] = useState<SlideDirection>(1);
	const [waitExpired, setWaitExpired] = useState(false);
	const [picked, setPicked] = useState<OnboardingIntentId[] | null>(null);
	const [saving, setSaving] = useState(false);
	const [skipping, setSkipping] = useState(false);
	const router = useRouter();

	const polling = stage.kind === "wait" && !waitExpired;
	const onboarding = useServerOnboarding(guildId, { poll: polling });
	const summary = useServerSummary(guildId, stage.kind !== "wait");

	useEffect(() => {
		if (stage.kind === "wait" && onboarding.data?.botPresent) setStage({ kind: "intents" });
	}, [stage.kind, onboarding.data?.botPresent]);

	useEffect(() => {
		if (!polling) return;
		const timer = setTimeout(() => setWaitExpired(true), BOT_WAIT_LIMIT_MS);
		return () => clearTimeout(timer);
	}, [polling]);

	function goTo(next: Stage, nextDirection: SlideDirection) {
		setDirection(nextDirection);
		setStage(next);
	}

	const hinted = sanitizeIntents(initialFor);
	const selected = picked ?? (hinted.length > 0 ? hinted : (onboarding.data?.intents ?? []));

	const toggle = (id: OnboardingIntentId) => setPicked(selected.includes(id) ? selected.filter((value) => value !== id) : sanitizeIntents([...selected, id]));

	const submitIntents = async () => {
		setSaving(true);
		try {
			await onboarding.saveIntents(selected);
			goTo({ kind: "setup", index: 0 }, 1);
		} catch (error) {
			notifyApiError(error, "목적을 저장하지 못했어요.");
		} finally {
			setSaving(false);
		}
	};

	const skipOnboarding = async () => {
		setSkipping(true);
		try {
			await onboarding.dismiss();
		} catch {
			// Not dismissing only leaves the 시작하기 prompt on the feature list; still let them in.
		}
		router.push(`/servers/${guildId}`);
	};

	const nextAfterSetup = (index: number) => goTo(index + 1 < selected.length ? { kind: "setup", index: index + 1 } : { kind: "done" }, 1);
	const previous = previousStage(stage, selected.length);

	const dotCount = 3 + selected.length;
	const dotIndex = stage.kind === "wait" ? 0 : stage.kind === "intents" ? 1 : stage.kind === "setup" ? 2 + stage.index : dotCount - 1;

	const renderStage = () => {
		if (stage.kind === "wait") {
			return (
				<BotWaitStep
					expired={waitExpired}
					onRetry={() => {
						setWaitExpired(false);
						onboarding.reload();
					}}
				/>
			);
		}
		if (stage.kind === "intents") return <IntentStep selected={selected} onToggle={toggle} />;
		if (!summary.data) {
			if (summary.error) {
				return (
					<ErrorPanel
						title="서버 정보를 불러오지 못했어요."
						message={summary.error.message}
						onRetry={summary.reload}
					/>
				);
			}
			return (
				<div role="status" aria-label="불러오고 있어요" className="flex flex-col gap-3">
					<Skeleton className="h-8 w-48 self-center" />
					<Skeleton className="h-40 w-full rounded-card" />
				</div>
			);
		}
		if (stage.kind === "setup") {
			const intent = selected[stage.index];
			if (!intent) return null;
			return (
				<IntentSetupStep
					guildId={guildId}
					intent={intent}
					summary={summary.data}
					patchSummary={summary.patch}
					reloadSummary={summary.reload}
				/>
			);
		}
		return <DoneStep guildId={guildId} progress={getOnboardingProgress(selected, summary.data)} />;
	};

	const renderActions = () => {
		if (stage.kind === "intents") {
			return (
				<>
					<Button variant="ghost" loading={skipping} disabled={saving} onClick={() => void skipOnboarding()} className="pointer-coarse:min-h-11">
						건너뛰기
					</Button>
					<Button variant="cta" loading={saving} disabled={selected.length === 0 || skipping} onClick={() => void submitIntents()} className="min-w-24 pointer-coarse:min-h-11">
						다음
					</Button>
				</>
			);
		}
		if (stage.kind === "setup") {
			const next = () => nextAfterSetup(stage.index);
			return (
				<>
					<span />
					<Button variant="cta" onClick={next} className="min-w-24 pointer-coarse:min-h-11">
						{stage.index + 1 >= selected.length ? "마치기" : "다음"}
					</Button>
				</>
			);
		}
		if (stage.kind === "done") {
			return (
				<>
					{selected.includes("music") ? (
						<Link href={`/player/${guildId}`} className={buttonVariants({ variant: "ghost", className: "pointer-coarse:min-h-11" })}>
							웹 플레이어 열기
						</Link>
					) : (
						<span />
					)}
					<Link href={`/servers/${guildId}`} className={buttonVariants({ variant: "cta", className: "min-w-24 pointer-coarse:min-h-11" })}>
						기능 목록으로
					</Link>
				</>
			);
		}
		return null;
	};
	const actions = renderActions();

	return (
		<div className={cn("mx-auto flex w-full max-w-xl flex-col gap-6 pt-4 sm:pt-8", actions && "pb-24")}>
			<NavbarContextPortal>
				<div className="min-w-0">{switcher}</div>
			</NavbarContextPortal>
			<div className="grid min-h-11 grid-cols-[1fr_auto_1fr] items-center gap-3">
				<div>
					{previous && (
						<Button variant="ghost" size="sm" icon={<ArrowLeft size={16} aria-hidden />} onClick={() => goTo(previous, -1)} className="pointer-coarse:min-h-11">
							이전
						</Button>
					)}
				</div>
				<StepDots current={dotIndex} total={dotCount} />
			</div>
			<SlideSwap slideKey={stageKey(stage)} direction={direction}>
				{renderStage()}
			</SlideSwap>
			{actions && <StepActionBar>{actions}</StepActionBar>}
		</div>
	);
}
