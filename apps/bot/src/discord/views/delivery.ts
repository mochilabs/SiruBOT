import { emoji } from '@sirubot/utils';
import type { DeliveryProgress, DeliveryTrackResult } from '@sirubot/utils/delivery';
import { kstParts } from '@sirubot/utils/kst';
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, escapeMarkdown } from 'discord.js';
import { notice } from '../../lib/notice.ts';
import { deliveryCarrierField, deliveryId, deliveryNumberField } from '../customIds.ts';

const MAX_PROGRESS_LINES = 5;
const DELIVERED = /(배송|배달)\s*완료/;

const pad = (value: number) => String(value).padStart(2, '0');
const joined = (parts: Array<string | null>) => parts.filter(Boolean).join(', ');

export function maskTrackingNumber(trackingNumber: string): string {
	const digits = trackingNumber.replaceAll('`', '');
	const visible = Math.min(4, Math.floor(digits.length / 3));
	return visible === 0 ? '…' : `${digits.slice(0, visible)}…${digits.slice(-visible)}`;
}

/** 시간대가 적혀 있지 않은 시각은 이미 한국 시각이에요. */
function parseTime(raw: string | null): Date | null {
	if (!raw) return null;
	const at = new Date(/(z|[+-]\d{2}:?\d{2})$/i.test(raw) ? raw : `${raw.replace(' ', 'T')}+09:00`);
	return Number.isNaN(at.getTime()) ? null : at;
}

function formatTime(raw: string): string {
	const at = parseTime(raw);
	if (!at) return escapeMarkdown(raw);
	const { month, day, hour, minute } = kstParts(at);
	return `${month + 1}월 ${day}일 ${pad(hour)}:${pad(minute)}`;
}

/** 보통 오래된 것부터 오지만 택배사마다 달라서 시각으로 방향을 정해요. 시각이 같거나 없는 내역은 받은 순서를 따라요. */
function newestFirst(progresses: DeliveryProgress[]): DeliveryProgress[] {
	const timed = progresses.map((progress) => ({ progress, at: parseTime(progress.time)?.getTime() }));
	const times = timed.flatMap(({ at }) => at ?? []);
	const alreadyNewestFirst = times.length > 0 && times[0]! > times.at(-1)!;
	const ordered = alreadyNewestFirst ? timed : timed.toReversed();
	if (times.length === timed.length) ordered.sort((a, b) => b.at! - a.at!);
	return ordered.map(({ progress }) => progress);
}

/** 배송이 끝났거나 번호가 customId에 담기지 않으면 새로고침 버튼이 없어요. */
function refreshRow(result: DeliveryTrackResult, trackingNumber: string) {
	const carrier = result.carrier.id;
	if (DELIVERED.test(result.stateText)) return null;
	if (!deliveryCarrierField.decode(carrier) || !deliveryNumberField.decode(trackingNumber)) return null;
	return new ActionRowBuilder<ButtonBuilder>().addComponents(
		new ButtonBuilder()
			.setCustomId(deliveryId.encode('refresh', { carrier, number: trackingNumber }))
			.setLabel('새로고침')
			.setEmoji(emoji('repeat'))
			.setStyle(ButtonStyle.Secondary)
	);
}

export function deliveryResultView(result: DeliveryTrackResult, trackingNumber: string) {
	const endpoint = (label: string, name: string | null, time: string | null) =>
		name ? `${label} ${escapeMarkdown(name)}${time ? ` (${formatTime(time)})` : ''}` : null;
	const route = [endpoint('출발', result.fromName, result.fromTime), endpoint('도착', result.toName, result.toTime)].filter(Boolean);

	const lines = [
		`### ${emoji('box')} ${escapeMarkdown(result.carrier.name || '택배')} 배송 조회`,
		`**상태**: ${escapeMarkdown(result.stateText || '정보 없음')}`
	];
	if (route.length > 0) lines.push(route.join(' → '));

	if (result.progresses.length > 0) {
		lines.push('', '**최근 배송 내역**');
		for (const { time, statusText, location } of newestFirst(result.progresses).slice(0, MAX_PROGRESS_LINES)) {
			lines.push(`- ${joined([time ? formatTime(time) : '시각 미상', escapeMarkdown(statusText), location && escapeMarkdown(location)])}`);
		}
		if (result.progresses.length > MAX_PROGRESS_LINES) lines.push(`- 그 외 ${result.progresses.length - MAX_PROGRESS_LINES}건 더 있어요.`);
	}
	lines.push(`-# tracker.delivery 기준, 운송장번호 \`${maskTrackingNumber(trackingNumber)}\``);

	const view = notice(lines.join('\n'));
	const row = refreshRow(result, trackingNumber);
	return row ? view.addActionRowComponents(row) : view;
}
