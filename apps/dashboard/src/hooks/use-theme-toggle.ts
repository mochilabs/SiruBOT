"use client";

import { useEffect, useState } from "react";
import { useTheme } from "next-themes";

export function useThemeToggle() {
	const { theme, resolvedTheme, setTheme } = useTheme();
	const [mounted, setMounted] = useState(false);
	useEffect(() => setMounted(true), []);

	const currentTheme: "dark" | "light" = (resolvedTheme ?? theme) === "light" ? "light" : "dark";

	const toggleTheme = () => {
		const nextTheme = currentTheme === "dark" ? "light" : "dark";
		const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
		if (!document.startViewTransition || reduceMotion) {
			setTheme(nextTheme);
			return;
		}
		document.startViewTransition(() => {
			setTheme(nextTheme);
		});
	};

	return { mounted, currentTheme, toggleTheme };
}
