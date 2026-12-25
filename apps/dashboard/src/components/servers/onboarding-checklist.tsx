"use client";

import { useState } from "react";
import Link from "next/link";
import { getOnboardingIntent } from "@sirubot/utils/onboarding";
import { ArrowRight, Check, Circle, X } from "lucide-react";

import { Button, buttonVariants } from "@/components/ui/button";
import { useServerOnboarding } from "@/hooks/use-server-onboarding";
import { notifyApiError } from "@/lib/notify";
import type { ServerSummary } from "@/lib/server-summary-schema";
import { cn } from "@/lib/utils";

import { countOnboardingProgress, getOnboardingProgress } from "./onboarding-progress";
import type { ServerTabKey } from "./server-tabs";

interface OnboardingChecklistProps {
	guildId: string;
	summary: ServerSummary;
	onSelect: (key: ServerTabKey) => void;
}

export function OnboardingChecklist({ guildId, summary, onSelect }: OnboardingChecklistProps) {
	const { data, dismiss } = useServerOnboarding(guildId);
	const [closing, setClosing] = useState(false);

	if (!data || data.dismissed) return null;

	const close = async () => {
		setClosing(true);
		try {
			await dismiss();
		} catch (error) {
			notifyApiError(error, "시작하기 카드를 닫지 못했어요.");
			setClosing(false);
		}
	};

	const closeButton = (
		<Button variant="ghost" size="sm" icon={<X size={14} aria-hidden />} loading={closing} onClick={() => void close()} className="shrink-0 pointer-coarse:min-h-11">
			닫기
		</Button>
	);

	if (data.intents.length === 0) {
		return (
			<section className="flex flex-col gap-3 border-b border-border-subtle pb-5 sm:flex-row sm:items-center">
				<p className="text-sm text-balance break-keep text-foreground sm:min-w-0 sm:flex-1">시루를 어떻게 쓰실지 고르면 맞는 설정부터 안내해 드려요.</p>
				<div className="flex items-center gap-3">
					<Link
						href={`/servers/${guildId}/onboarding`}
						className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "min-w-0 flex-1 shrink pointer-coarse:min-h-11 sm:flex-none sm:shrink-0")}
					>
						목적 고르고 시작하기
						<ArrowRight size={14} aria-hidden />
					</Link>
					{closeButton}
				</div>
			</section>
		);
	}

	const progress = getOnboardingProgress(data.intents, summary);
	const { done, total } = countOnboardingProgress(progress);
	if (total === 0 || done === total) return null;

	return (
		<section aria-label="시작하기" className="flex flex-col gap-3 border-b border-border-subtle pb-5">
			<div className="flex items-center justify-between gap-3">
				<div className="min-w-0">
					<h2 className="text-base font-semibold text-foreground">시작하기</h2>
					<p className="text-xs text-muted-foreground">
						{total}개 중 {done}개 완료
					</p>
				</div>
				{closeButton}
			</div>
			<div className="flex flex-col gap-3">
				{progress.map((entry, index) => (
					<section key={entry.intent} aria-label={getOnboardingIntent(entry.intent).label} className={cn("flex flex-col gap-0.5", index > 0 && "border-t border-border-subtle pt-3")}>
						<h3 className="px-3 text-xs font-medium text-muted-foreground">{getOnboardingIntent(entry.intent).label}</h3>
						<ul>
							{entry.items.map((item) => (
								<li key={item.key}>
									<button
										type="button"
										onClick={() => onSelect(item.tab)}
										className="flex w-full items-center gap-3 rounded-row px-3 py-2 text-left text-sm transition-colors duration-fast outline-none hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11"
									>
										{item.done ? <Check size={16} aria-hidden className="shrink-0 text-success" /> : <Circle size={16} aria-hidden className="shrink-0 text-muted-foreground" />}
										<span className={cn("min-w-0 flex-1", item.done ? "text-muted-foreground" : "text-foreground")}>{item.label}</span>
										<span className="sr-only">{item.done ? "완료" : "아직 안 했어요"}</span>
									</button>
								</li>
							))}
						</ul>
					</section>
				))}
			</div>
		</section>
	);
}
