"use client";

import { type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";
import { Slider as SliderPrimitive } from "@base-ui/react/slider";
import { useReducedMotion } from "framer-motion";

import { cn } from "@/lib/utils";

type SliderSize = "sm" | "md";

interface SliderBaseProps {
	min?: number;
	max?: number;
	step?: number;
	label: string;
	hideLabel?: boolean;
	formatValue?: (value: number) => string;
	/** false면 값 표시와 직접 입력을 숨겨요. */
	showValue?: boolean;
	/** 알약 아래 설명. 설정 화면에서는 Field 대신 이걸 써서 라벨 줄에 값이 함께 놓이게 해요. */
	description?: ReactNode;
	/** 기준선(예: 볼륨 100%). 값이 넘으면 넘는 부분을 더 진하게 칠해요. */
	reference?: number;
	/** 더블클릭하면 이 값으로 돌아가요. 트랙에 위치를 표시해요. */
	resetValue?: number;
	size?: SliderSize;
	disabled?: boolean;
	className?: string;
}

interface SliderProps extends SliderBaseProps {
	value?: number;
	defaultValue?: number;
	onChange?: (value: number) => void;
	onCommit?: (value: number) => void;
	/** 알약 안 왼쪽에 아이콘, 오른쪽에 값을 넣어 한 줄로 끝내요. 라벨 줄과 손잡이 눈금은 그리지 않아요. */
	icon?: ReactNode;
}

interface RangeSliderProps extends SliderBaseProps {
	value?: readonly [number, number];
	defaultValue?: readonly [number, number];
	onChange?: (value: [number, number]) => void;
	onCommit?: (value: [number, number]) => void;
}

// 알약 반지름. base-ui가 Control padding을 빼고 값을 계산하므로, 양 끝 반지름만큼 padding을 주면 눈금이 알약 곡선 안에 머물러요.
type PillVariant = SliderSize | "inline";

const RADIUS_PX: Record<PillVariant, number> = { sm: 7, md: 10, inline: 16 };
const MAX_AUTO_STOPS = 12;
const RUBBER_MAX_PX = 10;
const RUBBER_FALLOFF_PX = 60;

// 보이는 굵기와 별개로 터치 기기에서는 위아래 투명 영역을 덧붙여 누를 수 있는 높이를 44px로 맞춰요.
const SIZE_STYLES: Record<PillVariant, { control: string; hitArea: string; tick: string; text: string }> = {
	sm: {
		control: "h-3.5 px-1.75",
		hitArea: "after:-inset-y-1.5 pointer-coarse:after:-inset-y-3.75",
		tick: "h-1.5 w-0.5 group-data-dragging/slider:h-2.5",
		text: "text-xs",
	},
	md: {
		control: "h-5 px-2.5",
		hitArea: "after:-inset-y-1.5 pointer-coarse:after:-inset-y-3",
		tick: "h-2.5 w-0.75 group-data-dragging/slider:h-3.5",
		text: "text-xs",
	},
	inline: {
		control: "h-8 px-4",
		hitArea: "after:-inset-y-1 pointer-coarse:after:-inset-y-1.5",
		tick: "h-3.5 w-0.75 group-data-dragging/slider:h-5",
		text: "text-sm",
	},
};

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const toPercent = (value: number, min: number, max: number) => (max === min ? 0 : ((value - min) / (max - min)) * 100);
const decimalsOf = (n: number) => (String(n).split(".")[1] ?? "").length;
const firstNumber = (text: string) => {
	const match = text.match(/-?\d+(?:\.\d+)?/);
	return match ? Number(match[0]) : null;
};

/**
 * 직접 입력은 화면에 보이는 단위로 받아요(0.35 → "35%", 3000 → "3.0초").
 * formatValue(max)에 든 숫자와 max의 비율을 단위 배율로 삼아요. 숫자가 없으면 원래 값 그대로예요.
 */
function displayFactor(formatValue: (value: number) => string, max: number) {
	if (max === 0) return 1;
	const shown = firstNumber(formatValue(max));
	return shown === null || shown === 0 ? 1 : shown / max;
}

function snapToStep(raw: number, min: number, max: number, step: number) {
	const snapped = Math.round((raw - min) / step) * step + min;
	return clamp(Number(snapped.toFixed(Math.max(decimalsOf(step), decimalsOf(min)))), min, max);
}

/** 알약(Control 테두리 상자) 기준 x 좌표. 값 퍼센트는 양 끝 반지름을 뺀 안쪽 폭에서 계산돼요. */
const xAt = (percent: number, radius: number) => `(${radius}px + (100% - ${2 * radius}px) * ${percent / 100})`;

interface FillGeometry {
	start: number;
	end: number;
	/** 0을 기준으로 채울 때의 0 위치 퍼센트. 없으면 왼쪽 끝부터 채워요. */
	origin: number | null;
	radius: number;
}

function fillRect({ start, end, origin, radius }: FillGeometry) {
	if (origin === null) {
		return { left: "0px", right: `calc(100% - ${xAt(end, radius)} - ${radius}px)`, shape: "rounded-full" };
	}
	const towardStart = start < origin;
	const towardEnd = end > origin;
	const left = towardStart || !towardEnd ? `calc(${xAt(start, radius)} - ${radius}px)` : `calc(${xAt(start, radius)})`;
	const right = towardEnd || !towardStart ? `calc(100% - ${xAt(end, radius)} - ${radius}px)` : `calc(100% - ${xAt(end, radius)})`;
	const shape = towardStart && !towardEnd ? "rounded-l-full" : towardEnd && !towardStart ? "rounded-r-full" : "rounded-full";
	return { left, right, shape };
}

function useRubberBand(disabled: boolean | undefined) {
	const reduceMotion = useReducedMotion();
	const [stretch, setStretch] = useState<{ px: number; side: "start" | "end" } | null>(null);
	const cleanupRef = useRef<(() => void) | null>(null);

	useEffect(() => () => cleanupRef.current?.(), []);

	const onPointerDown = (event: PointerEvent<HTMLElement>) => {
		if (disabled || reduceMotion || event.button !== 0) return;
		const control = event.currentTarget;
		const handleMove = (move: globalThis.PointerEvent) => {
			const rect = control.getBoundingClientRect();
			const over = move.clientX < rect.left ? rect.left - move.clientX : move.clientX > rect.right ? move.clientX - rect.right : 0;
			if (over === 0) return setStretch(null);
			const px = RUBBER_MAX_PX * (1 - 1 / (over / RUBBER_FALLOFF_PX + 1));
			setStretch({ px, side: move.clientX < rect.left ? "start" : "end" });
		};
		const handleUp = () => {
			setStretch(null);
			cleanupRef.current?.();
		};
		cleanupRef.current?.();
		window.addEventListener("pointermove", handleMove);
		window.addEventListener("pointerup", handleUp);
		window.addEventListener("pointercancel", handleUp);
		cleanupRef.current = () => {
			window.removeEventListener("pointermove", handleMove);
			window.removeEventListener("pointerup", handleUp);
			window.removeEventListener("pointercancel", handleUp);
			cleanupRef.current = null;
		};
	};

	const style = (width: number): CSSProperties | undefined =>
		stretch && width > 0
			? { scale: `${1 + stretch.px / width} 1`, transformOrigin: stretch.side === "start" ? "right center" : "left center" }
			: undefined;

	return { stretching: stretch !== null, onPointerDown, style };
}

function useControlWidth() {
	const ref = useRef<HTMLDivElement>(null);
	const [width, setWidth] = useState(0);
	useEffect(() => {
		const el = ref.current;
		if (!el || typeof ResizeObserver === "undefined") return;
		const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
		observer.observe(el);
		return () => observer.disconnect();
	}, []);
	return [ref, width] as const;
}

interface ValueInputProps {
	value: number;
	factor: number;
	min: number;
	max: number;
	step: number;
	label: string;
	disabled?: boolean;
	formatValue: (value: number) => string;
	onSubmit: (value: number) => void;
}

function ValueInput({ value, factor, min, max, step, label, disabled, formatValue, onSubmit }: ValueInputProps) {
	const [draft, setDraft] = useState<string | null>(null);
	const buttonRef = useRef<HTMLButtonElement>(null);
	const returnFocus = useRef(false);

	useEffect(() => {
		if (draft !== null || !returnFocus.current) return;
		returnFocus.current = false;
		buttonRef.current?.focus();
	}, [draft]);

	const close = (keepFocus: boolean) => {
		returnFocus.current = keepFocus;
		setDraft(null);
	};

	const submit = (keepFocus: boolean) => {
		if (draft === null) return;
		const parsed = Number.parseFloat(draft);
		close(keepFocus);
		if (Number.isFinite(parsed)) onSubmit(snapToStep(parsed / factor, min, max, step));
	};

	if (draft === null) {
		return (
			<button
				ref={buttonRef}
				type="button"
				data-slot="slider-value"
				disabled={disabled}
				aria-label={`${label} 직접 입력, 현재 ${formatValue(value)}`}
				onClick={() => setDraft(String(Number((value * factor).toFixed(4))))}
				className="relative -mx-1.5 rounded-control px-1.5 py-0.5 text-sm font-bold tabular-nums text-foreground underline decoration-foreground/30 decoration-dotted underline-offset-4 transition-control after:absolute hover:bg-surface-3 hover:decoration-transparent active:bg-surface-3 disabled:no-underline after:inset-x-0 after:-inset-y-1 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:pointer-events-none disabled:text-muted-foreground pointer-coarse:after:-inset-y-2.5"
			>
				{formatValue(value)}
			</button>
		);
	}

	return (
		<input
			ref={(el) => {
				if (el && document.activeElement !== el) {
					el.focus();
					el.select();
				}
			}}
			type="number"
			inputMode="decimal"
			data-slot="slider-input"
			aria-label={`${label} 값`}
			min={Number((min * factor).toFixed(4))}
			max={Number((max * factor).toFixed(4))}
			step="any"
			value={draft}
			onChange={(event) => setDraft(event.target.value)}
			onBlur={() => submit(false)}
			onKeyDown={(event) => {
				if (event.key === "Enter") {
					event.preventDefault();
					submit(true);
				} else if (event.key === "Escape") {
					event.preventDefault();
					close(true);
				}
			}}
			className="w-20 rounded-control border-0 bg-input px-2 py-0.5 text-right text-sm font-bold tabular-nums text-foreground shadow-control-boundary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
		/>
	);
}

interface SliderCoreProps extends SliderBaseProps {
	values: number[];
	onValuesChange: (values: number[]) => void;
	onValuesCommit: (values: number[]) => void;
	icon?: ReactNode;
}

function SliderCore({
	values,
	onValuesChange,
	onValuesCommit,
	min = 0,
	max = 100,
	step = 1,
	label,
	hideLabel = false,
	formatValue = String,
	showValue = true,
	description,
	reference,
	resetValue,
	size = "md",
	disabled,
	icon,
	className,
}: SliderCoreProps) {
	const labelId = useId();
	const descriptionId = useId();
	const isRange = values.length > 1;
	const inline = icon !== undefined && !isRange;
	const variant: PillVariant = inline ? "inline" : size;
	const radius = RADIUS_PX[variant];
	const sizeStyle = SIZE_STYLES[variant];
	const [controlRef, controlWidth] = useControlWidth();
	const rubber = useRubberBand(disabled);
	const pendingKeyboardCommit = useRef<number[] | null>(null);
	const [jumping, setJumping] = useState(false);

	const percents = values.map((v) => toPercent(v, min, max));
	const start = Math.min(...percents);
	const end = Math.max(...percents);
	const origin = !isRange && min < 0 && max > 0 ? toPercent(0, min, max) : null;
	const fillStart = isRange ? start : origin !== null ? Math.min(start, origin) : 0;
	const fillEnd = isRange || origin === null ? end : Math.max(end, origin);
	const fill = fillRect({ start: fillStart, end: fillEnd, origin, radius });
	const fillStyle = { "--fill-left": fill.left, "--fill-right": fill.right } as CSSProperties;
	const fillClip = `inset(0 ${fill.right} 0 ${fill.left} round 9999px)`;

	const markValues = [...new Set([reference, resetValue].filter((v): v is number => v !== undefined && v > min && v < max))];
	const boostFrom = !isRange && origin === null && reference !== undefined && values[0] > reference ? toPercent(reference, min, max) : null;

	const resetToDefault = () => {
		if (resetValue === undefined || disabled) return;
		const next = values.map(() => resetValue);
		setJumping(true);
		onValuesChange(next);
		onValuesCommit(next);
	};

	const stepCount = step > 0 ? (max - min) / step : Infinity;
	const stops: number[] = [];
	if (stepCount <= MAX_AUTO_STOPS) {
		for (let i = 0; i <= stepCount; i += 1) {
			const p = toPercent(min + i * step, min, max);
			if (!percents.includes(p)) stops.push(p);
		}
	}

	const commitFromSlider = (next: number | readonly number[], reason: string) => {
		const list = typeof next === "number" ? [next] : [...next];
		if (reason === "keyboard") {
			pendingKeyboardCommit.current = list;
			return;
		}
		onValuesCommit(list);
	};

	const flushKeyboardCommit = (event: KeyboardEvent) => {
		if (event.key === "Shift" || !pendingKeyboardCommit.current) return;
		onValuesCommit(pendingKeyboardCommit.current);
		pendingKeyboardCommit.current = null;
	};

	const submitTyped = (index: number, typed: number) => {
		const next = [...values];
		next[index] = typed;
		if (isRange) {
			const other = next[1 - index];
			next[index] = index === 0 ? Math.min(typed, other) : Math.max(typed, other);
		}
		setJumping(true);
		onValuesChange(next);
		onValuesCommit(next);
	};

	const animateFill = jumping && !rubber.stretching;
	const fillMotion = animateFill ? "transition-[left,right,clip-path] duration-spatial-fast ease-spatial-fast" : "transition-none";
	const thumbMotion = animateFill ? "transition-[inset-inline-start,height] duration-spatial-fast ease-spatial-fast" : "transition-[height] duration-spatial-fast ease-spatial-fast";

	const inputFactor = displayFactor(formatValue, max);
	const thumbLabel = (index: number) => (isRange ? `${label} ${index === 0 ? "최솟값" : "최댓값"}` : label);

	const valueInputs = showValue && !inline && (
		<div className={cn("flex shrink-0 items-center gap-1 text-sm text-muted-foreground", (hideLabel || inline) && "min-w-14 justify-end")}>
			{values.map((v, index) => (
				<span key={index} className="flex items-center gap-1">
					{index > 0 && <span aria-hidden>–</span>}
					<ValueInput
						value={v}
						factor={inputFactor}
						min={min}
						max={max}
						step={step}
						label={thumbLabel(index)}
						disabled={disabled}
						formatValue={formatValue}
						onSubmit={(typed) => submitTyped(index, typed)}
					/>
				</span>
			))}
		</div>
	);
	// 라벨을 숨기면(주로 Field 안) 라벨 줄 없이 알약 옆에 값을 둬요.
	const besidePill = hideLabel || inline;

	return (
		<div className={cn("w-full space-y-2", className)}>
			{besidePill ? null : (
				<div className="flex min-h-6 items-center justify-between gap-3">
					<span id={labelId} className="text-sm font-medium text-muted-foreground">
						{label}
					</span>
					{valueInputs}
				</div>
			)}

			<div className={cn(besidePill && "flex items-center gap-3")}>
			{besidePill && (
				<span id={labelId} className="sr-only">
					{label}
				</span>
			)}
			<SliderPrimitive.Root
				data-slot="slider"
				data-size={size}
				className="group/slider min-w-0 flex-1"
				value={values}
				min={min}
				max={max}
				step={step}
				largeStep={step * 10}
				disabled={disabled}
				thumbAlignment="center"
				thumbCollisionBehavior="none"
				aria-labelledby={labelId}
				aria-describedby={description ? descriptionId : undefined}
				onValueChange={(next) => onValuesChange(typeof next === "number" ? [next] : [...next])}
				onValueCommitted={(next, details) => commitFromSlider(next, details.reason)}
				onKeyUp={flushKeyboardCommit}
				onBlur={() => {
					if (!pendingKeyboardCommit.current) return;
					onValuesCommit(pendingKeyboardCommit.current);
					pendingKeyboardCommit.current = null;
				}}
			>
				<SliderPrimitive.Control
					ref={controlRef}
					data-slot="slider-control"
					onPointerDown={(event) => {
						setJumping(true);
						rubber.onPointerDown(event);
					}}
					onPointerMove={(event) => {
						if (event.buttons !== 0) setJumping(false);
					}}
					onKeyDown={() => setJumping(true)}
					onDoubleClick={resetToDefault}
					title={resetValue !== undefined && !disabled ? `두 번 누르면 기본값(${formatValue(resetValue)})으로 돌아가요` : undefined}
					style={rubber.style(controlWidth)}
					className={cn(
						"relative flex w-full cursor-pointer touch-none items-center rounded-full select-none",
						"after:absolute after:inset-x-0",
						sizeStyle.hitArea,
						"has-focus-visible:ring-2 has-focus-visible:ring-ring has-focus-visible:ring-offset-2 has-focus-visible:ring-offset-background",
						"data-disabled:cursor-default",
						rubber.stretching ? "transition-none" : "transition-[scale] duration-spatial-default ease-spatial-default",
						sizeStyle.control,
					)}
				>
					<div
						aria-hidden
						data-slot="slider-surface"
						className="pointer-events-none absolute inset-0 overflow-hidden rounded-full bg-secondary shadow-control-boundary transition-control group-hover/slider:bg-surface-3 group-data-disabled/slider:bg-secondary"
					>
						{origin !== null && (
							<span
								data-slot="slider-origin"
								className="absolute top-1/2 h-3/5 w-px -translate-1/2 bg-foreground/25"
								style={{ left: `calc${xAt(origin, radius)}` }}
							/>
						)}
						<div
							data-slot="slider-fill"
							style={fillStyle}
							className={cn(
								"absolute inset-y-0 right-(--fill-right) left-(--fill-left) bg-primary-control group-data-dragging/slider:bg-primary-control-hover group-data-disabled/slider:bg-foreground/25",
								fill.shape,
								fillMotion,
							)}
						/>
						{boostFrom !== null && (
							<div
								data-slot="slider-boost"
								className={cn("absolute inset-y-0 right-(--fill-right) rounded-r-full bg-primary-control-text/15", fillMotion)}
								style={{ ...fillStyle, left: `calc${xAt(boostFrom, radius)}` }}
							/>
						)}
						{markValues.map((mark) => {
							const p = toPercent(mark, min, max);
							return (
								<span
									key={mark}
									data-slot="slider-mark"
									className={cn(
										"absolute top-1/2 h-3/5 w-px -translate-1/2 rounded-full",
										p >= fillStart && p <= fillEnd ? "bg-primary-control-text/40" : "bg-foreground/30",
									)}
									style={{ left: `calc${xAt(p, radius)}` }}
								/>
							);
						})}
						{stops.map((p) => (
							<span
								key={p}
								data-slot="slider-stop"
								className={cn(
									"absolute top-1/2 size-1 -translate-1/2 rounded-full",
									p >= fillStart && p <= fillEnd ? "bg-primary-control-text/60" : "bg-foreground/25",
								)}
								style={{ left: `calc${xAt(p, radius)}` }}
							/>
						))}
						{inline && (
							<InlineContent icon={icon} value={formatValue(values[0])} textClass={sizeStyle.text} clip={fillClip} fillMotion={fillMotion} />
						)}
					</div>

					<SliderPrimitive.Track data-slot="slider-track" className="relative h-full w-full">
						{values.map((_, index) => (
							<SliderPrimitive.Thumb
								key={index}
								index={index}
								data-slot="slider-thumb"
								aria-label={inline ? label : thumbLabel(index)}
								getAriaValueText={(formatted, value) => (Number.isFinite(value) ? formatValue(value) : formatted)}
								className={cn(
									"top-1/2 rounded-full bg-primary-control-text outline-none select-none",
									"after:absolute after:-inset-x-3 after:-inset-y-3",
									"group-data-disabled/slider:opacity-0",
									inline && "opacity-0",
									sizeStyle.tick,
									thumbMotion,
								)}
							/>
						))}
					</SliderPrimitive.Track>
				</SliderPrimitive.Control>
			</SliderPrimitive.Root>
			{besidePill && valueInputs}
			</div>
			{description && (
				<p id={descriptionId} className="text-xs text-muted-foreground sm:text-sm">
					{description}
				</p>
			)}
		</div>
	);
}

interface InlineContentProps {
	icon: ReactNode;
	value: string;
	textClass: string;
	clip: string;
	fillMotion: string;
}

/** 같은 내용을 두 겹으로 그려, 채움 위 부분만 잘라 글자색을 바꿔요. 경계가 글자 한가운데를 지나도 양쪽 다 읽혀요. */
function InlineContent({ icon, value, textClass, clip, fillMotion }: InlineContentProps) {
	const row = cn("absolute inset-0 flex items-center justify-between gap-2 px-3 font-bold tabular-nums", textClass);
	return (
		<>
			<div className={cn(row, "text-foreground group-data-disabled/slider:text-muted-foreground")}>
				<span className="flex size-5 items-center justify-center">{icon}</span>
				<span>{value}</span>
			</div>
			<div data-slot="slider-inline-fill" className={cn(row, "text-primary-control-text", fillMotion)} style={{ clipPath: clip }}>
				<span className="flex size-5 items-center justify-center">{icon}</span>
				<span>{value}</span>
			</div>
		</>
	);
}

function useMaybeControlled<T>(value: T | undefined, fallback: T) {
	const [inner, setInner] = useState(fallback);
	return [value ?? inner, setInner] as const;
}

function Slider({ value, defaultValue, onChange, onCommit, min = 0, ...props }: SliderProps) {
	const [current, setCurrent] = useMaybeControlled(value, defaultValue ?? min);
	return (
		<SliderCore
			{...props}
			min={min}
			values={[current]}
			onValuesChange={([next]) => {
				setCurrent(next);
				onChange?.(next);
			}}
			onValuesCommit={([next]) => onCommit?.(next)}
		/>
	);
}

function RangeSlider({ value, defaultValue, onChange, onCommit, min = 0, max = 100, ...props }: RangeSliderProps) {
	const [current, setCurrent] = useMaybeControlled<readonly [number, number]>(value, defaultValue ?? [min, max]);
	return (
		<SliderCore
			{...props}
			min={min}
			max={max}
			values={[...current]}
			onValuesChange={([a, b]) => {
				setCurrent([a, b]);
				onChange?.([a, b]);
			}}
			onValuesCommit={([a, b]) => onCommit?.([a, b])}
		/>
	);
}

export { RangeSlider, Slider };
export type { RangeSliderProps, SliderProps, SliderSize };
