import { useEffect, useState } from "react";

const KEYBOARD_MIN_PX = 100;

export interface KeyboardInset {
	bottom: number;
	maxHeight: number;
}

export function useKeyboardInset(): KeyboardInset | null {
	const [inset, setInset] = useState<KeyboardInset | null>(null);
	useEffect(() => {
		const vv = window.visualViewport;
		if (!vv) return;
		const baseHeight = Math.max(window.innerHeight, vv.height);
		const update = () => {
			if (baseHeight - vv.height < KEYBOARD_MIN_PX) return setInset(null);
			const next = {
				bottom: Math.max(0, Math.round(window.innerHeight - vv.offsetTop - vv.height)),
				maxHeight: Math.max(220, Math.round(vv.height - 16)),
			};
			setInset((cur) => (cur?.bottom === next.bottom && cur.maxHeight === next.maxHeight ? cur : next));
		};
		update();
		vv.addEventListener("resize", update);
		vv.addEventListener("scroll", update);
		return () => {
			vv.removeEventListener("resize", update);
			vv.removeEventListener("scroll", update);
		};
	}, []);
	return inset;
}
