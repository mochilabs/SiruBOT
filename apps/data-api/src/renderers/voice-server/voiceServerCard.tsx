import type { ReactNode } from 'react';
import { CARD_FONT, RADIUS, themedTokens, W, type CardTokens } from '@sirubot/cards';
import type { VoiceServerCardInput } from '@sirubot/utils/dataApiContract';
import { THEME_PRESET_DEFAULT, THEME_PRESET_HEX, normalizeThemePreset } from '@sirubot/utils/guildSettingsContract';
import { Box, renderCardPng } from '../shared/takumiKit.tsx';

/** 휴대폰에서는 절반도 안 되는 폭으로 줄어서, 글자를 크게 잡아요. */
export const VOICE_SERVER_CARD_WIDTH = 760;
const PAD = 12;
const AXIS_WIDTH = 80;
const PANEL_PAD = 22;
const PLOT = { width: VOICE_SERVER_CARD_WIDTH - (PAD + PANEL_PAD) * 2 - AXIS_WIDTH, height: 120 };
/** 끝점과 선이 위아래에서 잘리지 않게 두는 여유예요. */
const INSET = 10;

export interface ChartPoint {
	at: number;
	value: number | null;
}

/** 축 끝을 1, 2, 5로 시작하는 깔끔한 수로 올려요. */
export function niceMax(value: number, floor: number): number {
	const target = Math.max(value, floor);
	const unit = 10 ** Math.floor(Math.log10(target));
	return [1, 2, 5, 10].map((step) => step * unit).find((step) => step >= target)!;
}

/** 연결이 끊겼던 곳에서 선을 나눠요. 이어 그리면 그동안에도 정상이었던 것처럼 보여요. */
export function segments(points: readonly ChartPoint[]): { at: number; value: number }[][] {
	const runs: { at: number; value: number }[][] = [[]];
	for (const { at, value } of points) {
		if (value !== null) runs.at(-1)!.push({ at, value });
		else if (runs.at(-1)!.length > 0) runs.push([]);
	}
	return runs.filter((run) => run.length > 0);
}

export function spanLabel(ms: number): string {
	const exact = Math.max(1, Math.round(ms / 60_000));
	if (exact < 60) return `${exact}분 전`;
	const minutes = Math.round(exact / 10) * 10;
	const [hours, rest] = [Math.floor(minutes / 60), minutes % 60];
	return rest === 0 ? `${hours}시간 전` : `${hours}시간 ${rest}분 전`;
}

interface ChartProps {
	title: string;
	unit: string;
	points: ChartPoint[];
	/** 값이 아주 작을 때도 이만큼은 축에 담아서, 작은 흔들림이 크게 보이지 않게 해요. */
	floor: number;
	tokens: CardTokens;
}

function Chart({ title, unit, points, floor, tokens: t }: ChartProps): ReactNode {
	const runs = segments(points);
	const values = runs.flat().map(({ value }) => value);
	const top = niceMax(Math.max(0, ...values), floor);
	const from = points[0]!.at;
	const to = Math.max(points.at(-1)!.at, from + 1);
	const x = (at: number) => INSET + ((at - from) / (to - from)) * (PLOT.width - INSET * 2);
	const y = (value: number) => PLOT.height - INSET - (value / top) * (PLOT.height - INSET * 2);
	const now = points.at(-1)!.value;
	const axisText = { fontSize: 24, color: t.mutedForeground } as const;

	return (
		<Box style={{ flexDirection: 'column', background: t.surface1, borderRadius: RADIUS.control, padding: `20px ${PANEL_PAD}px 14px` }}>
			<Box style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
				<Box style={{ fontSize: 26, fontWeight: W.semibold, color: t.mutedForeground }}>{title}</Box>
				<Box style={{ fontSize: 34, fontWeight: W.bold, color: t.foreground }}>
					{now === null ? '연결 끊김' : `${now.toLocaleString('ko-KR')}${unit}`}
				</Box>
			</Box>
			<Box style={{ alignItems: 'stretch' }}>
				<svg width={PLOT.width} height={PLOT.height} viewBox={`0 0 ${PLOT.width} ${PLOT.height}`} fill="none">
					{[0, top].map((value) => (
						<path key={value} d={`M0 ${y(value)}H${PLOT.width}`} stroke={t.border} strokeWidth={2} />
					))}
					{runs.map((run) => {
						const line = run
							.map(({ at, value }, index) => `${index === 0 ? 'M' : 'L'}${x(at).toFixed(1)} ${y(value).toFixed(1)}`)
							.join('');
						return run.length === 1 ? (
							<circle key={run[0]!.at} cx={x(run[0]!.at)} cy={y(run[0]!.value)} r={4} fill={t.brand} />
						) : (
							<g key={run[0]!.at}>
								<path
									d={`${line}L${x(run.at(-1)!.at).toFixed(1)} ${y(0)}L${x(run[0]!.at).toFixed(1)} ${y(0)}Z`}
									fill={t.brand}
									fillOpacity={0.12}
								/>
								<path d={line} stroke={t.brand} strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" />
							</g>
						);
					})}
					{now !== null && <circle cx={x(to)} cy={y(now)} r={8} fill={t.brand} stroke={t.surface1} strokeWidth={4} />}
				</svg>
				<Box style={{ flexDirection: 'column', justifyContent: 'space-between', width: AXIS_WIDTH, paddingLeft: 10, ...axisText }}>
					<Box>{top.toLocaleString('ko-KR')}</Box>
					<Box>0</Box>
				</Box>
			</Box>
			<Box style={{ justifyContent: 'space-between', width: PLOT.width, marginTop: 4, ...axisText }}>
				<Box>{spanLabel(to - from)}</Box>
				<Box>지금</Box>
			</Box>
		</Box>
	);
}

export function renderVoiceServerCard({ themePreset, samples }: VoiceServerCardInput): Promise<Buffer> {
	const tokens = themedTokens(THEME_PRESET_HEX[normalizeThemePreset(themePreset)], THEME_PRESET_HEX[THEME_PRESET_DEFAULT]);
	const pick = (key: 'pingMs' | 'playing') => samples.map((sample) => ({ at: sample.at, value: sample[key] }));
	return renderCardPng(
		<Box
			style={{
				width: VOICE_SERVER_CARD_WIDTH,
				flexDirection: 'column',
				gap: 12,
				padding: PAD,
				background: tokens.background,
				fontFamily: CARD_FONT
			}}
		>
			<Chart title="응답 속도" unit="ms" points={pick('pingMs')} floor={50} tokens={tokens} />
			<Chart title="재생 중인 서버" unit="곳" points={pick('playing')} floor={5} tokens={tokens} />
		</Box>,
		{ width: VOICE_SERVER_CARD_WIDTH }
	);
}
