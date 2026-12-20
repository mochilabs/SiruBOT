"use client";

import { useEffect, useState } from "react";
import { type OnboardingIntentId, sanitizeIntents } from "@sirubot/utils/onboarding";

import { Swap } from "@/components/motion/primitives";
import { NavbarContextPortal } from "@/components/navbar/navbar-slots";
import { Skeleton } from "@/components/ui/skeleton";
import { useServerOnboarding } from "@/hooks/use-server-onboarding";
import { useServerSummary } from "@/hooks/use-server-summary";
import { notifyApiError } from "@/lib/notify";

import { getOnboardingProgress } from "../onboarding-progress";

import { BotWaitStep } from "./bot-wait-step";
import { DoneStep } from "./done-step";
import { IntentSetupStep } from "./intent-setup-step";
import { IntentStep } from "./intent-step";
import { StepDots } from "./step-dots";

export const BOT_WAIT_LIMIT_MS = 15_000;

type Stage = { kind: "wait" } | { kind: "intents" } | { kind: "setup"; index: number } | { kind: "done" };

function stageKey(stage: Stage): string {
	return stage.kind === "setup" ? `setup-${stage.index}` : stage.kind;
}

interface OnboardingFlowProps {
	guildId: string;
	/** Raw `?for=` value; only a hint for the preselection. */
	initialFor: string | null;
	switcher: React.ReactNode;
}

export function OnboardingFlow({ guildId, initialFor, switcher }: OnboardingFlowProps) {
	const [stage, setStage] = useState<Stage>({ kind: "wait" });
	const [waitExpired, setWaitExpired] = useState(false);
	const [picked, setPicked] = useState<OnboardingIntentId[] | null>(null);
	const [saving, setSaving] = useState(false);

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

	const hinted = sanitizeIntents(initialFor);
	const selected = picked ?? (hinted.length > 0 ? hinted : (onboarding.data?.intents ?? []));

	const toggle = (id: OnboardingIntentId) => setPicked(selected.includes(id) ? selected.filter((value) => value !== id) : sanitizeIntents([...selected, id]));

	const submitIntents = async () => {
		setSaving(true);
		try {
			await onboarding.saveIntents(selected);
			setStage({ kind: "setup", index: 0 });
		} catch (error) {
			notifyApiError(error, "목적을 저장하지 못했어요.");
		} finally {
			setSaving(false);
		}
	};

	const nextAfterSetup = (index: number) => setStage(index + 1 < selected.length ? { kind: "setup", index: index + 1 } : { kind: "done" });

	const dotCount = 3 + selected.length;
	const dotIndex = stage.kind === "wait" ? 0 : stage.kind === "intents" ? 1 : stage.kind === "setup" ? 2 + stage.index : dotCount - 1;

	const renderStage = () => {
		if (stage.kind === "wait") return <BotWaitStep expired={waitExpired} onRetry={() => setWaitExpired(false)} />;
		if (stage.kind === "intents") return <IntentStep selected={selected} saving={saving} onToggle={toggle} onNext={() => void submitIntents()} />;
		if (!summary.data) {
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
					last={stage.index + 1 >= selected.length}
					summary={summary.data}
					patchSummary={summary.patch}
					reloadSummary={summary.reload}
					onNext={() => nextAfterSetup(stage.index)}
				/>
			);
		}
		return <DoneStep guildId={guildId} intents={selected} progress={getOnboardingProgress(selected, summary.data)} />;
	};

	return (
		<div className="mx-auto flex w-full max-w-xl flex-col gap-6 pt-4 sm:pt-8">
			<NavbarContextPortal>
				<div className="min-w-0">{switcher}</div>
			</NavbarContextPortal>
			<StepDots current={dotIndex} total={dotCount} />
			<Swap swapKey={stageKey(stage)} className="grid w-full">
				<div className="w-full">{renderStage()}</div>
			</Swap>
		</div>
	);
}
