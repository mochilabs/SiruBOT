import { useEffect, useState } from "react";

const KEYBOARD_MIN_PX = 100;
/** Pinch-zoom also shrinks the visual viewport, so anything above 1x is never the keyboard. */
const MAX_KEYBOARD_SCALE = 1.01;
/** Android adds its autofill row after the keyboard is up, and some browsers send no event for it. */
const SETTLE_MS = [120, 350, 800];

export interface KeyboardInset {
	/** Gap between the layout viewport bottom and the visual viewport bottom. */
	bottom: number;
	maxHeight: number;
	/** Vertical centre of the visible area, for centred dialogs. */
	centerTop: number;
}

function isTextEntryFocused(): boolean {
	const el = document.activeElement;
	if (!(el instanceof HTMLElement)) return false;
	return el.isContentEditable || el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && !["checkbox", "radio", "button", "submit", "range", "file", "color"].includes(el.type));
}

/**
 * Soft-keyboard geometry from the visual viewport. Measured against the live layout
 * viewport on every event (no mount-time baseline, so it also works when the modal opens
 * with the keyboard already up) and only while a text field is focused and the page is not zoomed.
 */
export function useKeyboardInset(): KeyboardInset | null {
	const [inset, setInset] = useState<KeyboardInset | null>(null);
	useEffect(() => {
		const vv = window.visualViewport;
		if (!vv) return;
		const update = () => {
			const shrink = window.innerHeight - vv.height;
			if (vv.scale > MAX_KEYBOARD_SCALE || shrink < KEYBOARD_MIN_PX || !isTextEntryFocused()) return setInset(null);
			const next: KeyboardInset = {
				bottom: Math.max(0, Math.round(window.innerHeight - vv.offsetTop - vv.height)),
				maxHeight: Math.max(220, Math.round(vv.height - 16)),
				centerTop: Math.round(vv.offsetTop + vv.height / 2),
			};
			setInset((cur) => (cur && cur.bottom === next.bottom && cur.maxHeight === next.maxHeight && cur.centerTop === next.centerTop ? cur : next));
		};
		let timers: ReturnType<typeof setTimeout>[] = [];
		const cancel = () => timers.forEach(clearTimeout);
		const updateUntilSettled = () => {
			update();
			cancel();
			timers = SETTLE_MS.map((ms) => setTimeout(update, ms));
		};
		updateUntilSettled();
		vv.addEventListener("resize", updateUntilSettled);
		vv.addEventListener("scroll", update);
		document.addEventListener("focusin", updateUntilSettled);
		document.addEventListener("focusout", updateUntilSettled);
		return () => {
			cancel();
			vv.removeEventListener("resize", updateUntilSettled);
			vv.removeEventListener("scroll", update);
			document.removeEventListener("focusin", updateUntilSettled);
			document.removeEventListener("focusout", updateUntilSettled);
		};
	}, []);
	return inset;
}
