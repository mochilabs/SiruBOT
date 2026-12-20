import Link from "next/link";
import { getOnboardingIntent, type OnboardingIntentId } from "@sirubot/utils/onboarding";
import { Check, Circle } from "lucide-react";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import { countOnboardingProgress, type OnboardingIntentProgress } from "../onboarding-progress";

interface DoneStepProps {
	guildId: string;
	intents: readonly OnboardingIntentId[];
	progress: OnboardingIntentProgress[];
}

export function DoneStep({ guildId, intents, progress }: DoneStepProps) {
	const { done, total } = countOnboardingProgress(progress);
	return (
		<div className="flex flex-col gap-5">
			<div className="space-y-1 text-center">
				<h2 className="text-xl font-bold text-foreground">{total > 0 && done === total ? "준비가 끝났어요" : "기본 설정이 끝났어요"}</h2>
				{total > 0 && <p className="text-sm text-muted-foreground">{total}개 중 {done}개를 마쳤어요. 남은 건 언제든 이어서 할 수 있어요.</p>}
			</div>
			<div className="flex flex-col gap-4 rounded-card bg-card p-4 shadow-sm sm:p-6">
				{progress.map((entry, index) => (
					<section key={entry.intent} aria-label={getOnboardingIntent(entry.intent).label} className={cn("flex flex-col gap-1", index > 0 && "border-t border-border-subtle pt-4")}>
						<h3 className="px-3 text-sm font-semibold text-foreground">{getOnboardingIntent(entry.intent).label}</h3>
						<ul>
							{entry.items.map((item) => (
								<li key={item.key}>
									<Link
										href={`/servers/${guildId}?tab=${item.tab}`}
										className="flex items-center gap-3 rounded-row px-3 py-2 text-sm transition-colors duration-fast hover:bg-surface-2 pointer-coarse:min-h-11"
									>
										{item.done ? <Check size={16} aria-hidden className="text-success" /> : <Circle size={16} aria-hidden className="text-muted-foreground" />}
										<span className={cn("min-w-0 flex-1", item.done ? "text-muted-foreground" : "text-foreground")}>{item.label}</span>
										<span className="sr-only">{item.done ? "완료" : "아직 안 했어요"}</span>
									</Link>
								</li>
							))}
						</ul>
					</section>
				))}
			</div>
			<div className="flex flex-col gap-2 sm:flex-row sm:justify-center">
				<Link href={`/servers/${guildId}`} className={buttonVariants({ variant: "cta", className: "pointer-coarse:min-h-11" })}>
					기능 목록으로
				</Link>
				{intents.includes("music") && (
					<Link href={`/player/${guildId}`} className={buttonVariants({ variant: "secondary", className: "pointer-coarse:min-h-11" })}>
						웹 플레이어 열기
					</Link>
				)}
			</div>
		</div>
	);
}
