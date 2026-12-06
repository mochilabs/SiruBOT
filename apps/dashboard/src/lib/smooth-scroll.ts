const INTERRUPT_EVENTS = ["wheel", "touchstart", "keydown", "pointerdown"] as const;

let cancelActive: (() => void) | null = null;

const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;

// Native smooth scrolling stops at any programmatic scroll, and framer-motion calls window.scrollTo
// while measuring `height: "auto"` animations, so the position is set every frame instead.
export function smoothScrollTo(top: number, { reducedMotion = false }: { reducedMotion?: boolean } = {}) {
	cancelActive?.();
	const target = Math.max(0, Math.min(top, document.documentElement.scrollHeight - window.innerHeight));
	const start = window.scrollY;
	const distance = target - start;
	if (reducedMotion || Math.abs(distance) < 2) {
		window.scrollTo({ top: target, behavior: "instant" });
		return;
	}

	const duration = Math.min(900, Math.max(350, Math.abs(distance) * 0.12));
	const startedAt = performance.now();
	let frame = 0;

	const stop = () => {
		cancelAnimationFrame(frame);
		for (const name of INTERRUPT_EVENTS) window.removeEventListener(name, stop);
		if (cancelActive === stop) cancelActive = null;
	};

	const step = (now: number) => {
		const progress = Math.min(1, (now - startedAt) / duration);
		window.scrollTo({ top: start + distance * easeOutCubic(progress), behavior: "instant" });
		if (progress < 1) frame = requestAnimationFrame(step);
		else stop();
	};

	for (const name of INTERRUPT_EVENTS) window.addEventListener(name, stop, { passive: true });
	cancelActive = stop;
	frame = requestAnimationFrame(step);
}
