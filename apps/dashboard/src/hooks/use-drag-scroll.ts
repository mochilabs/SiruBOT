import { useEffect, useRef } from "react";

const DRAG_THRESHOLD_PX = 4;

/** Lets a horizontally overflowing row scroll with a mouse: drag it, or turn the vertical wheel into sideways scroll. Touch already scrolls natively. */
export function useDragScroll<T extends HTMLElement>() {
	const ref = useRef<T>(null);

	useEffect(() => {
		const el = ref.current;
		if (!el) return;
		let startX = 0;
		let startScroll = 0;
		let dragging = false;
		let moved = false;

		const onPointerDown = (event: PointerEvent) => {
			if (event.pointerType !== "mouse" || event.button !== 0) return;
			dragging = true;
			moved = false;
			startX = event.clientX;
			startScroll = el.scrollLeft;
		};
		const onPointerMove = (event: PointerEvent) => {
			if (!dragging) return;
			const delta = event.clientX - startX;
			if (!moved && Math.abs(delta) < DRAG_THRESHOLD_PX) return;
			moved = true;
			el.scrollLeft = startScroll - delta;
		};
		const endDrag = () => {
			dragging = false;
		};
		const swallowClickAfterDrag = (event: MouseEvent) => {
			if (!moved) return;
			event.preventDefault();
			event.stopPropagation();
			moved = false;
		};
		const onWheel = (event: WheelEvent) => {
			if (el.scrollWidth <= el.clientWidth || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
			const max = el.scrollWidth - el.clientWidth;
			const next = Math.min(max, Math.max(0, el.scrollLeft + event.deltaY));
			if (next === el.scrollLeft) return;
			event.preventDefault();
			el.scrollLeft = next;
		};

		el.addEventListener("pointerdown", onPointerDown);
		window.addEventListener("pointermove", onPointerMove);
		window.addEventListener("pointerup", endDrag);
		window.addEventListener("pointercancel", endDrag);
		el.addEventListener("click", swallowClickAfterDrag, true);
		el.addEventListener("wheel", onWheel, { passive: false });
		return () => {
			el.removeEventListener("pointerdown", onPointerDown);
			window.removeEventListener("pointermove", onPointerMove);
			window.removeEventListener("pointerup", endDrag);
			window.removeEventListener("pointercancel", endDrag);
			el.removeEventListener("click", swallowClickAfterDrag, true);
			el.removeEventListener("wheel", onWheel);
		};
	}, []);

	return ref;
}
