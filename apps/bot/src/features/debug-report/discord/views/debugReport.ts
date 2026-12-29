import { addSeparator, createContainer, emoji } from '@sirubot/utils';
import { ActionRowBuilder, AttachmentBuilder, ButtonBuilder, FileBuilder, time, TimestampStyles, type ContainerBuilder } from 'discord.js';
import { supportButton } from '../../../../lib/errorView.ts';
import { escapeText } from '../../../../lib/escapeText.ts';
import { notice } from '../../../../lib/notice.ts';
import { truncateText } from '../../../../lib/text.ts';
import type { DebugReport, DebugSection, DebugValue } from '../../application/debugReport.ts';
import { DEBUG_DAILY_LIMIT, formatDebugCode, type DebugIssue } from '../../application/debugReports.ts';

const VALUE_MAX = 200;
/** 디스코드는 한 메시지의 글을 모두 합쳐 4,000자까지 받아요. */
const REPORT_TEXT_MAX = 3_700;

const codeBox = (code: string) => `\`\`\`\n${formatDebugCode(code)}\n\`\`\``;
const at = (ms: number, style: 'R' | 'D') => time(new Date(ms), style);

function issueText(issue: Exclude<DebugIssue, { kind: 'unavailable' }>): string {
	switch (issue.kind) {
		case 'issued':
			return [
				`### ${emoji('tools')} 디버그 코드를 만들었어요`,
				codeBox(issue.code),
				'버그를 알려 줄 때 이 코드를 함께 보내 주세요.',
				`-# 지금의 재생 상태, 필터, 서버 설정, 연결 상태를 담았어요. 대화 내용과 사용자 ID는 담지 않아요.`,
				`-# 봇 제작자만 열어볼 수 있고, ${at(issue.expiresAt, TimestampStyles.LongDate)}에 지워져요.`
			].join('\n');
		case 'cooldown':
			return [
				`### ${emoji('hourglass')} 방금 만든 코드가 있어요`,
				codeBox(issue.code),
				`이 코드를 그대로 보내도 돼요. 그 뒤에 바뀐 설정을 담으려면 ${at(issue.retryAt, TimestampStyles.RelativeTime)} 새로 만들어 주세요.`
			].join('\n');
		case 'making':
			return `### ${emoji('hourglass')} 코드를 만들고 있어요\n먼저 쓴 명령에 곧 코드가 나와요.`;
		case 'daily':
			return [
				`### ${emoji('hourglass')} 오늘은 코드를 더 만들 수 없어요`,
				`하루에 ${DEBUG_DAILY_LIMIT}개까지 만들 수 있어요. 앞에서 만든 코드를 보내 주시거나, ${at(issue.retryAt, TimestampStyles.RelativeTime)} 다시 만들어 주세요.`
			].join('\n');
	}
}

export function debugIssueView(issue: Exclude<DebugIssue, { kind: 'unavailable' }>, supportServerUrl: string | null): ContainerBuilder {
	const view = notice(issueText(issue));
	return supportServerUrl
		? view.addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(supportButton(supportServerUrl, '버그 알리러 가기')))
		: view;
}

function shownValue(value: DebugValue): string {
	if (value === null) return '없음';
	if (typeof value === 'boolean') return value ? '예' : '아니요';
	return escapeText(truncateText(String(value), VALUE_MAX));
}

const sectionText = (title: string, section: DebugSection) =>
	[`**${title}**`, ...Object.entries(section).map(([label, value]) => `${label}: ${shownValue(value)}`)].join('\n');

export function debugReportMessage(code: string, report: DebugReport): { view: ContainerBuilder; file: AttachmentBuilder } {
	const name = `debug-${code}.json`;
	const createdAt = Date.parse(report.createdAt);
	const view = createContainer().addTextDisplayComponents((text) =>
		text.setContent(`### ${emoji('tools')} ${formatDebugCode(code)}\n-# ${time(new Date(createdAt), TimestampStyles.LongDateTime)}에 만들었어요.`)
	);
	const omitted: string[] = [];
	let left = REPORT_TEXT_MAX;
	for (const [title, section] of Object.entries(report.sections)) {
		const shown = sectionText(title, section);
		if (shown.length > left) {
			omitted.push(title);
			continue;
		}
		left -= shown.length;
		addSeparator(view);
		view.addTextDisplayComponents((text) => text.setContent(shown));
	}
	if (omitted.length > 0) view.addTextDisplayComponents((text) => text.setContent(`-# 길어서 파일에만 넣었어요: ${omitted.join(', ')}`));
	view.addFileComponents(new FileBuilder().setURL(`attachment://${name}`));
	return { view, file: new AttachmentBuilder(Buffer.from(JSON.stringify({ code: formatDebugCode(code), ...report }, null, 2)), { name }) };
}
