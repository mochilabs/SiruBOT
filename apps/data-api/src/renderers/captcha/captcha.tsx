import type { ReactNode } from 'react';
import { CARD_FONT } from '@sirubot/cards';
import { Box, renderCardPng } from '../shared/takumiKit.tsx';

const WIDTH = 480;
const HEIGHT = 180;
const PAPER = '#f3eef2';
const INKS = ['#1f2a44', '#5b2333', '#23503b', '#4a2f6b', '#6b3f12'];

const between = (min: number, max: number) => min + Math.random() * (max - min);
const pick = <T,>(items: readonly T[]): T => items[Math.floor(Math.random() * items.length)]!;

function wave(): string {
	const points = Array.from({ length: 5 }, (_, i) => `${(i * WIDTH) / 4} ${between(20, HEIGHT - 20)}`);
	return `M${points[0]} Q${points[1]} ${points[2]} T${points[3]} T${points[4]}`;
}

function captcha(text: string): ReactNode {
	const step = (WIDTH - 60) / text.length;
	return (
		<Box style={{ position: 'relative', width: WIDTH, height: HEIGHT, backgroundColor: PAPER, fontFamily: CARD_FONT }}>
			{[...text].map((letter, i) => (
				<Box
					key={i}
					style={{
						position: 'absolute',
						left: 30 + i * step + between(-6, 6),
						top: between(18, 50),
						width: step,
						justifyContent: 'center',
						fontSize: between(76, 100),
						lineHeight: 1,
						fontWeight: pick([500, 700, 900]),
						color: pick(INKS),
						transform: `rotate(${between(-26, 26)}deg) skewX(${between(-14, 14)}deg)`
					}}
				>
					{letter}
				</Box>
			))}
			<svg width={WIDTH} height={HEIGHT} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} fill="none" style={{ position: 'absolute', left: 0, top: 0 }}>
				{Array.from({ length: 4 }, (_, i) => (
					<path key={i} d={wave()} stroke={i < 2 ? pick(INKS) : PAPER} strokeWidth={between(2.5, 5)} />
				))}
				{Array.from({ length: 70 }, (_, i) => (
					<circle key={i} cx={between(0, WIDTH)} cy={between(0, HEIGHT)} r={between(1, 3)} fill={pick(INKS)} />
				))}
			</svg>
		</Box>
	);
}

export const renderCaptcha = (text: string): Promise<Buffer> => renderCardPng(captcha(text), { width: WIDTH, height: HEIGHT });
