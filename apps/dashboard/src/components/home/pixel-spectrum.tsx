import { cn } from "@/lib/utils";

const COLUMNS = 72;
const ROWS = 14;
const CELL = 10;
const heights = Array.from({ length: COLUMNS }, (_, x) =>
	Math.max(1, Math.round((0.55 + 0.45 * Math.sin(x * 0.19)) * (0.45 + 0.55 * Math.abs(Math.sin(x * 1.7))) * ROWS)),
);

export function PixelSpectrum({ playing, className }: { playing: boolean; className?: string }) {
	return (
		<svg
			aria-hidden
			viewBox={`0 0 ${COLUMNS * CELL} ${ROWS * CELL}`}
			preserveAspectRatio="xMidYMax slice"
			shapeRendering="crispEdges"
			className={cn("pointer-events-none fill-primary-control", className)}
		>
			{heights.map((height, x) => (
				<g key={x} className="pixel-bar" style={{ animationDelay: `${-(x % 9) * 230}ms`, animationPlayState: playing ? "running" : "paused" }}>
					{Array.from({ length: height }, (_, y) => (
						<rect key={y} x={x * CELL} y={(ROWS - 1 - y) * CELL} width={CELL - 2} height={CELL - 2} opacity={y === height - 1 ? 0.55 : 0.18} />
					))}
				</g>
			))}
		</svg>
	);
}
