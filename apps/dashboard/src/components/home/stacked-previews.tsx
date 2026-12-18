"use client";

import { type PointerEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { m } from "framer-motion";

import { PILL_SWITCH_GROUP, pillSwitchItem } from "@/components/home/pill-switch";
import { cn } from "@/lib/utils";

interface Card {
	label: string;
	content: ReactNode;
}

// 뒤 카드는 오른쪽 위로 살짝 비켜 있어요. 앞으로 나오는 카드는 바로 맨 위로 올라와 아래에서 떠오르듯 나타나요.
const BACK = { x: "4%", y: "-7%", scale: 0.93, opacity: 0.55 };
const SWAP_MS = 500;
const EASE = [0.16, 1, 0.3, 1] as const;

// `active`를 넘기면 바깥(스크롤 등)에서 앞 카드를 정해요.
export function StackedPreviews({ cards, active }: { cards: readonly [Card, Card]; active?: number }) {
	const [front, setFront] = useState(active ?? 0);
	useEffect(() => {
		if (active !== undefined) setFront(active);
	}, [active]);
	// 카드가 움직이는 동안 포인터 아래로 지나가도 다시 바뀌지 않게 잠가요.
	const lockedUntil = useRef(0);

	const show = (index: number) => {
		if (index === front || Date.now() < lockedUntil.current) return;
		lockedUntil.current = Date.now() + SWAP_MS;
		setFront(index);
	};

	const bringForward = (index: number) => (event: PointerEvent) => {
		if (event.pointerType === "mouse") show(index);
	};

	return (
		<div>
			<div className="grid pt-8 max-sm:overflow-x-clip sm:pt-10">
				{cards.map((card, index) => {
					const isFront = index === front;
					return (
						<m.div
							key={card.label}
							className={cn("col-start-1 row-start-1 min-w-0 origin-top-right", !isFront && "cursor-pointer")}
							initial={false}
							style={{ zIndex: isFront ? 2 : 1 }}
							animate={isFront ? { x: "0%", y: "0%", scale: 1, opacity: 1 } : BACK}
							transition={{ duration: SWAP_MS / 1000, ease: EASE }}
							onPointerEnter={bringForward(index)}
							onClick={() => show(index)}
							aria-hidden={!isFront}
						>
							<div className={cn(!isFront && "pointer-events-none select-none")} inert={!isFront}>
								{card.content}
							</div>
						</m.div>
					);
				})}
			</div>
			<div className={cn(PILL_SWITCH_GROUP, "mx-auto mt-4")} role="group" aria-label="미리보기 선택">
				{cards.map((card, index) => (
					<button
						key={card.label}
						type="button"
						aria-pressed={index === front}
						onClick={() => setFront(index)}
						className={pillSwitchItem(index === front)}
					>
						<span className="whitespace-nowrap">{card.label}</span>
					</button>
				))}
			</div>
		</div>
	);
}
