import {
	renderSecurityText,
	SECURITY_EVIDENCE_DAYS,
	SECURITY_MESSAGES,
	SECURITY_TIMEOUT_MINUTES,
	type SecurityAction,
	type SecurityMessage,
	type SecurityMessageKey,
	type SecurityVariables
} from '@sirubot/utils/security';
import { createContainer, emoji, WARN_COLOR, type AppEmojiFallbackKey } from '@sirubot/utils';
import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	MessageFlags,
	SnowflakeUtil,
	type ContainerBuilder,
	type MessageCreateOptions
} from 'discord.js';
import { escapeText } from '../../../../lib/escapeText.ts';
import { notice } from '../../../../lib/notice.ts';
import { truncateText } from '../../../../lib/text.ts';
import type { Evidence, SecurityAlert, SecurityMessagePort } from '../../application/securityService.ts';
import { securityId } from '../customIds.ts';

const HEADING_EMOJI: Record<SecurityMessageKey, AppEmojiFallbackKey> = {
	spamAlert: 'shield',
	spamDm: 'hourglass',
	trapWarning: 'warning',
	trapAlert: 'target',
	trapDm: 'warning'
};
const WARN_MESSAGES: ReadonlySet<SecurityMessageKey> = new Set(['spamAlert', 'trapWarning', 'trapAlert']);
const OLD_ACCOUNT_MS = 30 * 24 * 60 * 60 * 1000;
const EVIDENCE_LINES = 10;
const EVIDENCE_LINE_LENGTH = 200;

const DONE: Record<SecurityAction, string> = {
	delete: '글을 지웠어요.',
	timeout: `글을 지우고 ${SECURITY_TIMEOUT_MINUTES}분 타임아웃을 줬어요.`,
	kick: '서버에서 추방했어요.',
	ban: '서버에서 차단했어요.'
};
const TOLD: Record<SecurityAction, string> = {
	delete: '글을 지웠어요.',
	timeout: `${SECURITY_TIMEOUT_MINUTES}분 동안 글을 쓸 수 없어요.`,
	kick: '서버에서 추방됐어요. 초대 링크로 다시 들어올 수 있어요.',
	ban: '서버에서 차단됐어요. 운영진이 풀어 줘야 다시 들어올 수 있어요.'
};
const WARNED: Record<Exclude<SecurityAction, 'delete'>, string> = {
	timeout: `${SECURITY_TIMEOUT_MINUTES}분 동안 글을 쓸 수 없어요`,
	kick: '바로 서버에서 추방돼요',
	ban: '바로 서버에서 차단돼요'
};
const FAILED: Record<SecurityAction, string> = {
	delete: '',
	timeout: '타임아웃을 주지 못했어요.',
	kick: '추방하지 못했어요.',
	ban: '차단하지 못했어요.'
};

const payload = (container: ContainerBuilder): MessageCreateOptions => ({
	components: [container],
	flags: [MessageFlags.IsComponentsV2],
	allowedMentions: { parse: [] }
});

function card(key: SecurityMessageKey, message: SecurityMessage | undefined, variables: SecurityVariables, fixedLines: readonly string[] = []) {
	const template = message?.text ?? SECURITY_MESSAGES[key].text.replace(/^(#+) /, `$1 ${emoji(HEADING_EMOJI[key])} `);
	const container = createContainer(message?.accentColor);
	if (!message?.accentColor && WARN_MESSAGES.has(key)) container.setAccentColor(WARN_COLOR);
	const text = [renderSecurityText(template, variables), ...fixedLines].join('\n');
	return container.addTextDisplayComponents((display) => display.setContent(text));
}

function alertView(alert: SecurityAlert): ContainerBuilder {
	const { action, punished, incidentId } = alert;
	const created = SnowflakeUtil.timestampFrom(alert.userId);
	const fixed = [
		...(punished ? [] : [`${emoji('error')} **${FAILED[action]}** 시루봇 권한과 역할 순서를 확인해 주세요.`]),
		...(alert.kind === 'trap' && created < Date.now() - OLD_ACCOUNT_MS ? ['-# 만든 지 오래된 계정이에요. 해킹됐을 수 있어요'] : []),
		`-# <t:${Math.floor(Date.now() / 1000)}:f>`
	];
	const buttons = [
		new ButtonBuilder().setCustomId(securityId.encode('evidence', { incidentId })).setLabel('지운 글 보기').setStyle(ButtonStyle.Secondary)
	];
	if (action === 'timeout' && punished) {
		buttons.push(
			new ButtonBuilder().setCustomId(securityId.encode('release', { incidentId })).setLabel('타임아웃 풀기').setStyle(ButtonStyle.Secondary)
		);
	}
	if (action !== 'ban' || !punished) {
		buttons.push(new ButtonBuilder().setCustomId(securityId.encode('ban', { incidentId })).setLabel('차단하기').setStyle(ButtonStyle.Danger));
	}
	return card(
		alert.kind === 'trap' ? 'trapAlert' : 'spamAlert',
		alert.message,
		{
			'{유저}': `<@${alert.userId}>`,
			'{유저이름}': escapeText(alert.userName),
			'{서버}': escapeText(alert.guildName),
			'{채널}': `<#${alert.channelId}>`,
			'{개수}': String(alert.count),
			'{조치}': punished ? DONE[action] : DONE.delete
		},
		fixed
	).addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(buttons));
}

export const securityMessages: SecurityMessagePort = {
	alert: (alert) => payload(alertView(alert)),
	dm: ({ kind, guildName, userName, action, message }) => {
		const server = escapeText(guildName);
		return payload(
			card(
				kind === 'trap' ? 'trapDm' : 'spamDm',
				message,
				{ '{유저이름}': escapeText(userName), '{서버}': server, '{조치}': TOLD[action] },
				// The DM carries the bot's name, so words the server wrote are marked as theirs.
				message ? [`-# ${server} 서버 운영진이 쓴 안내예요. 시루봇은 비밀번호나 QR 코드를 묻지 않아요`] : []
			)
		);
	},
	trapWarning: ({ guildName, action, message }) =>
		payload(card('trapWarning', message, { '{서버}': escapeText(guildName), '{조치}': WARNED[action] }))
};

/** Links in deleted spam stay readable but cannot be pressed. */
const defuse = (content: string): string => escapeText(content.replace(/https?:\/\//gi, '')).replace(/\.(?=[a-z]{2,})/gi, '[.]');

export function evidenceView(evidence: readonly Evidence[]): ContainerBuilder {
	if (evidence.length === 0) return notice(`${emoji('scroll')} 보여드릴 글이 없어요.`);
	const lines = [...new Set(evidence.map(({ content }) => content.replace(/\s+/g, ' ').trim()))];
	const shown = lines.slice(0, EVIDENCE_LINES).map((line) => `> ${defuse(truncateText(line, EVIDENCE_LINE_LENGTH))}`);
	const hidden = evidence.length - shown.length;
	return notice(
		[
			`### ${emoji('scroll')} 지운 글 ${evidence.length}개`,
			...shown,
			`-# ${hidden > 0 ? `같거나 남은 글 ${hidden}개는 줄였어요. ` : ''}지운 글은 ${SECURITY_EVIDENCE_DAYS}일 뒤에 사라져요`
		].join('\n')
	);
}

export const evidenceGoneView = () => notice(`${emoji('clock')} 지운 글이 이미 사라졌어요. ${SECURITY_EVIDENCE_DAYS}일 동안만 보관해요.`);

export function banConfirmView(userId: string, incidentId: string): ContainerBuilder {
	return notice(
		`### ${emoji('warning')} <@${userId}> 님을 차단할까요?\n서버에서 나가고, 차단을 풀 때까지 다시 들어올 수 없어요.`,
		WARN_COLOR
	).addActionRowComponents(
		new ActionRowBuilder<ButtonBuilder>().addComponents(
			new ButtonBuilder().setCustomId(securityId.encode('banYes', { incidentId })).setLabel('차단하기').setStyle(ButtonStyle.Danger),
			new ButtonBuilder().setCustomId(securityId.encode('banNo')).setLabel('그대로 두기').setStyle(ButtonStyle.Secondary)
		)
	);
}

/** What the alert becomes. The deleted messages stay one press away. */
export function resolvedView(kind: 'released' | 'banned', staffId: string, userId: string, incidentId: string): ContainerBuilder {
	const text =
		kind === 'banned'
			? `### ${emoji('success')} 차단했어요\n<@${staffId}> 님이 <@${userId}> 님을 차단했어요.\n-# 서버 설정의 차단 목록에서 풀 수 있어요`
			: `### ${emoji('success')} 타임아웃을 풀었어요\n<@${staffId}> 님이 <@${userId}> 님의 타임아웃을 풀었어요. 지운 글은 돌아오지 않아요.`;
	return notice(text).addActionRowComponents(
		new ActionRowBuilder<ButtonBuilder>().addComponents(
			new ButtonBuilder().setCustomId(securityId.encode('evidence', { incidentId })).setLabel('지운 글 보기').setStyle(ButtonStyle.Secondary)
		)
	);
}
