import { ONBOARDING_INTENTS, type OnboardingIntentId } from "@sirubot/utils/onboarding";
import { Check } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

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
					return (
						<button
							key={intent.id}
							type="button"
							aria-pressed={active}
							onClick={() => onToggle(intent.id)}
							className={cn(
								"relative flex flex-col gap-1.5 rounded-card bg-card p-4 text-left shadow-sm transition-control duration-fast outline-none hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.99] pointer-coarse:min-h-11",
								active && "ring-2 ring-primary",
							)}
						>
							<span className="flex items-center justify-between gap-2">
								<span aria-hidden className="text-2xl leading-none">
									{intent.emoji}
								</span>
								<span
									aria-hidden
									className={cn("flex size-5 items-center justify-center rounded-full transition-colors duration-fast", active ? "bg-primary text-primary-foreground" : "bg-surface-3 text-transparent")}
								>
									<Check size={12} />
								</span>
							</span>
							<span className="text-base font-semibold text-foreground">{intent.label}</span>
							<span className="text-xs text-muted-foreground sm:text-sm">{intent.description}</span>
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
