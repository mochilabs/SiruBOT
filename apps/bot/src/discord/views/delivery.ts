import { emoji } from '@sirubot/utils';
import { escapeMarkdown } from 'discord.js';
import type { DeliveryTrackResult } from '@sirubot/utils/delivery';
import { notice } from '../../lib/notice.ts';

const MAX_PROGRESS_LINES = 5;

export function deliveryResultView(result: DeliveryTrackResult, trackingNumber: string) {
	const lines: string[] = [`### ${emoji('box')} ${result.carrier.name || '택배사 정보 없음'} 배송 조회`, ''];
	lines.push(`**상태**: ${result.stateText || '정보 없음'}`);

	const route: string[] = [];
	if (result.fromName) route.push(`출발 ${escapeMarkdown(result.fromName)}${result.fromTime ? ` (${result.fromTime})` : ''}`);
	if (result.toName) route.push(`도착 ${escapeMarkdown(result.toName)}${result.toTime ? ` (${result.toTime})` : ''}`);
	if (route.length > 0) {
		lines.push(route.join(' → '));
	}

	if (result.progresses.length > 0) {
		lines.push('', '**최근 배송 내역**');
		for (const progress of result.progresses.slice(0, MAX_PROGRESS_LINES)) {
			const parts = [progress.time ?? '시각 미상', escapeMarkdown(progress.statusText ?? '')].filter(Boolean).join(' · ');
			const location = progress.location ? ` · ${escapeMarkdown(progress.location)}` : '';
			lines.push(`- ${parts}${location}`);
		}
		if (result.progresses.length > MAX_PROGRESS_LINES) lines.push(`- 그 외 ${result.progresses.length - MAX_PROGRESS_LINES}건 더 있어요.`);
	}

	lines.push('', `-# tracker.delivery 기준 · 운송장번호 \`${trackingNumber}\``);

	return notice(lines.join('\n'));
}
