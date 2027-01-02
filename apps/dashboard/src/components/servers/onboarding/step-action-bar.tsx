import { Portal } from "@/components/overlay/portal";

/** Pinned to the viewport so the buttons stay put while steps of different heights slide past. */
export function StepActionBar({ children }: { children: React.ReactNode }) {
	return (
		<Portal>
			<div data-slot="onboarding-action-bar" className="pointer-events-none fixed inset-x-0 bottom-(--float-bottom) z-(--z-savebar) px-(--page-margin)">
				<div role="group" aria-label="단계 이동" className="pointer-events-auto mx-auto flex w-full max-w-xl items-center justify-between gap-3 rounded-card bg-surface-3 p-2 shadow-lg">
					{children}
				</div>
			</div>
		</Portal>
	);
}
