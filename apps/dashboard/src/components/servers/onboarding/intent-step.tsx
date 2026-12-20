import { ONBOARDING_INTENTS, type OnboardingIntentId } from "@sirubot/utils/onboarding";
import { Check } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import { INTENT_ICONS } from "./intent-icons";

interface IntentStepProps {
	selected: readonly OnboardingIntentId[];
	saving: boolean;
	onToggle: (id: OnboardingIntentId) => void;
	onNext: () => void;
}

export function IntentStep({ selected, saving, onToggle, onNext }: IntentStepProps) {
	return (
		<div className="flex flex-col gap-5">
			<div className="space-y-1 text-center">
				<h2 className="text-xl font-bold text-foreground">시루를 어떻게 쓰실 건가요?</h2>
				<p className="text-sm text-muted-foreground">여러 개를 골라도 돼요. 고른 것부터 설정을 도와드려요.</p>
			</div>
			<div role="group" aria-label="사용 목적" className="grid gap-3 sm:grid-cols-2">
				{ONBOARDING_INTENTS.map((intent) => {
					const active = selected.includes(intent.id);
					const Icon = INTENT_ICONS[intent.id];
					return (
						<button
							key={intent.id}
							type="button"
							aria-pressed={active}
							onClick={() => onToggle(intent.id)}
							className={cn(
								"flex items-start gap-3 rounded-card p-4 text-left shadow-sm transition-colors duration-fast outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset pointer-coarse:min-h-11",
								active ? "bg-accent text-accent-foreground" : "bg-card text-foreground hover:bg-surface-2",
							)}
						>
							<span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-control bg-surface-3 text-primary-text">
								<Icon size={20} />
							</span>
							<span className="flex min-w-0 flex-1 flex-col gap-0.5">
								<span className="text-base font-semibold">{intent.label}</span>
								<span className="text-xs break-keep text-muted-foreground sm:text-sm">{intent.description}</span>
							</span>
							<span
								aria-hidden
								className={cn(
									"mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full transition-colors duration-fast",
									active ? "bg-primary-control text-primary-control-text" : "border border-border text-transparent",
								)}
							>
								<Check size={12} strokeWidth={3} />
							</span>
						</button>
					);
				})}
			</div>
			<Button variant="cta" size="lg" loading={saving} disabled={selected.length === 0} onClick={onNext} className="w-full pointer-coarse:min-h-11">
				다음
			</Button>
		</div>
	);
}
