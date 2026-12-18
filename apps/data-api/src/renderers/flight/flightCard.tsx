import { CARD_FONT } from '@sirubot/cards';
import type { FlightEndpoint, FlightStatus } from '@sirubot/utils';
import { Box, ellipsis, renderCardPng } from '../shared/takumiKit.tsx';

const W = 720;
const H = 252;
const TEXT = '#f2f3f5';
const MUTED = '#949ba4';
const TRACK = 'rgba(255,255,255,0.14)';

const PHASE_LABEL: Record<FlightStatus['phase'], string> = {
	scheduled: '출발 전',
	departed: '비행 중',
	arrived: '도착',
	cancelled: '결항',
	diverted: '회항'
};

const PHASE_COLOR: Record<FlightStatus['phase'], string> = {
	scheduled: '#93c5fd',
	departed: '#34d399',
	arrived: '#a3a3a3',
	cancelled: '#f87171',
	diverted: '#fbbf24'
};

export function formatLocalTime(iso: string | null, timeZone: string | null): string {
	if (!iso) return '--:--';
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return '--:--';
	try {
		return new Intl.DateTimeFormat('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: timeZone ?? 'UTC' }).format(date);
	} catch {
		return '--:--';
	}
}

export function delayLabel(minutes: number | null): { text: string; color: string } {
	if (minutes === null || Math.abs(minutes) < 5) return { text: '정시', color: '#34d399' };
	if (minutes < 0) return { text: `${-minutes}분 일찍`, color: '#34d399' };
	return { text: `${minutes}분 지연`, color: minutes >= 30 ? '#f87171' : '#fbbf24' };
}

export function remainingText(arrivalIso: string | null, now: number): string | null {
	if (!arrivalIso) return null;
	const diff = Date.parse(arrivalIso) - now;
	if (Number.isNaN(diff) || diff <= 0) return null;
	const totalMinutes = Math.round(diff / 60_000);
	const hours = Math.floor(totalMinutes / 60);
	const minutes = totalMinutes % 60;
	return hours > 0 ? `도착까지 ${hours}시간 ${minutes}분` : `도착까지 ${minutes}분`;
}

// Show the timetable time only when the live time moved away from it, in airport-board words.
export function timeCaption(end: Pick<FlightEndpoint, 'scheduled' | 'actualOrEstimated' | 'isActual' | 'timezone'>): string {
	const status = end.isActual ? '실제' : '예정';
	const scheduled = formatLocalTime(end.scheduled, end.timezone);
	const shown = formatLocalTime(end.actualOrEstimated ?? end.scheduled, end.timezone);
	return shown === scheduled ? status : `${status} · 계획 ${scheduled}`;
}

// Numbered terminals read well as "T2"; letters ("D" at Gimpo, "B" at LaGuardia) would turn into "TD", so spell them out.
export function terminalLabel(terminal: string): string {
	return /^\d/.test(terminal) ? `T${terminal}` : `터미널 ${terminal}`;
}

function Place({ end, align }: { end: FlightEndpoint; align: 'flex-start' | 'flex-end' }) {
	const gateLine = [end.terminal ? terminalLabel(end.terminal) : null, end.gate ? `게이트 ${end.gate}` : null].filter(Boolean).join(' · ');
	return (
		<Box style={{ flexDirection: 'column', alignItems: align, width: 220 }}>
			<Box style={{ fontSize: 44, fontWeight: 700 }}>{end.iata ?? '---'}</Box>
			<Box style={{ ...ellipsis, fontSize: 18, color: MUTED, maxWidth: 220 }}>{end.city ?? end.name ?? ''}</Box>
			<Box style={{ fontSize: 30, fontWeight: 600, marginTop: 14 }}>
				{formatLocalTime(end.actualOrEstimated ?? end.scheduled, end.timezone)}
			</Box>
			<Box style={{ fontSize: 15, color: MUTED }}>{timeCaption(end)}</Box>
			<Box style={{ fontSize: 15, color: MUTED, minHeight: 20 }}>{gateLine}</Box>
		</Box>
	);
}

export async function renderFlightCard(flight: FlightStatus, now = Date.now()): Promise<Buffer> {
	const accent = PHASE_COLOR[flight.phase];
	const delay = flight.phase === 'cancelled' ? null : delayLabel(flight.delayMinutes);
	const progress = flight.progressPercent ?? 0;
	const remaining = flight.phase === 'departed' ? remainingText(flight.destination.actualOrEstimated, now) : null;
	const card = (
		<Box
			style={{
				width: W,
				height: H,
				boxSizing: 'border-box',
				flexDirection: 'column',
				padding: 28,
				borderRadius: 28,
				backgroundColor: '#1e1f22',
				fontFamily: CARD_FONT,
				color: TEXT
			}}
		>
			<Box style={{ alignItems: 'center', justifyContent: 'space-between' }}>
				<Box style={{ fontSize: 22, fontWeight: 700 }}>{`${flight.ident}${flight.aircraftType ? ` · ${flight.aircraftType}` : ''}`}</Box>
				<Box style={{ alignItems: 'center', gap: 10 }}>
					{delay ? <Box style={{ fontSize: 16, fontWeight: 600, color: delay.color }}>{delay.text}</Box> : null}
					<Box style={{ fontSize: 16, fontWeight: 700, color: '#1e1f22', backgroundColor: accent, borderRadius: 999, padding: '4px 14px' }}>
						{PHASE_LABEL[flight.phase]}
					</Box>
				</Box>
			</Box>

			<Box style={{ justifyContent: 'space-between', alignItems: 'flex-start', marginTop: 18 }}>
				<Place end={flight.origin} align="flex-start" />
				<Box
					style={{
						flexDirection: 'column',
						flexGrow: 1,
						alignItems: 'center',
						justifyContent: 'flex-start',
						paddingTop: 30,
						paddingLeft: 12,
						paddingRight: 12
					}}
				>
					<Box style={{ width: '100%', height: 8, borderRadius: 999, backgroundColor: TRACK }}>
						<Box style={{ width: `${progress}%`, height: 8, borderRadius: 999, backgroundColor: accent }} />
					</Box>
					<Box style={{ fontSize: 15, color: MUTED, marginTop: 10 }}>{flight.progressPercent === null ? '' : `${progress}%`}</Box>
					<Box style={{ fontSize: 15, color: MUTED }}>{remaining ?? ''}</Box>
				</Box>
				<Place end={flight.destination} align="flex-end" />
			</Box>
		</Box>
	);
	return renderCardPng(card, { width: W, height: H });
}
