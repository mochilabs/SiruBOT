"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, m, useReducedMotion } from "framer-motion";

import { ScrollTopArrow } from "@/components/motion/form-icons";
import { M3_SPRING } from "@/components/motion/tokens";
import { useHasUnsavedActiveSettings } from "@/components/servers/settings-shared";
import { smoothScrollTo } from "@/lib/smooth-scroll";

export function ScrollToTop() {
	const [isVisible, setIsVisible] = useState(false);
	const [burst, setBurst] = useState(0);
	const saveBarActive = useHasUnsavedActiveSettings();
	const reducedMotion = Boolean(useReducedMotion());

	useEffect(() => {
		const toggleVisibility = () => {
			setIsVisible(window.scrollY > 400);
		};

		window.addEventListener("scroll", toggleVisibility, { passive: true });
		return () => window.removeEventListener("scroll", toggleVisibility);
	}, []);

	const scrollToTop = () => {
		setBurst((n) => n + 1);
		smoothScrollTo(0, { reducedMotion });
	};

	return (
		<AnimatePresence>
			{isVisible && !saveBarActive && (
				<m.button
					initial={{ opacity: 0, y: 12, scale: 0.92 }}
					animate={{ opacity: 1, y: 0, scale: 1 }}
					exit={{ opacity: 0, y: 8, scale: 0.94 }}
					transition={
						reducedMotion
							? { duration: 0 }
							: {
									default: M3_SPRING.expressive.fastSpatial,
									opacity: M3_SPRING.expressive.fastEffects,
								}
					}
					onClick={scrollToTop}
					className="fixed bottom-[calc(max(var(--tabbar-h),0.75rem)+0.25rem+env(safe-area-inset-bottom))] right-[calc(1rem+env(safe-area-inset-right))] z-(--z-float) hidden h-11 w-11 items-center justify-center rounded-control border border-border-subtle bg-surface-2 text-foreground shadow-lg transition-colors duration-fast hover:bg-surface-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:flex md:bottom-[calc(2rem+env(safe-area-inset-bottom))] md:right-[calc(2rem+env(safe-area-inset-right))]"
					aria-label="맨 위로 가기"
				>
					<ScrollTopArrow burstKey={burst} size={20} />
				</m.button>
			)}
		</AnimatePresence>
	);
}