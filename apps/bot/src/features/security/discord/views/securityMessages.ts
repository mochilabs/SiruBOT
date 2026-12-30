import {
	renderSecurityText,
	SECURITY_EVIDENCE_DAYS,
	SECURITY_MESSAGES,
	SECURITY_TIMEOUT_MINUTES,
	type SecurityAction,
	type SecurityMessage,
	type SecurityMessageKey,
	type SecuritySettings,
	type SecurityVariables
} from '@sirubot/utils/security';
import { createContainer, emoji, WARN_COLOR, type AppEmojiFallbackKey } from '@sirubot/utils';
import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	MediaGalleryBuilder,
	MediaGalleryItemBuilder,
	MessageFlags,
	SnowflakeUtil,
	type ContainerBuilder,
	type MessageCreateOptions
} from 'discord.js';
import { escapeText } from '../../../../lib/escapeText.ts';
import { notice } from '../../../../lib/notice.ts';
import { truncateText } from '../../../../lib/text.ts';
import type { Evidence, SecurityAlert, SecurityMessagePort } from '../../application/securityService.ts';
import type { VerificationMessagePort, VerifyScreen } from '../../application/verificationService.ts';
import { securityId, verifyId } from '../customIds.ts';

const HEADING_EMOJI: Record<SecurityMessageKey, AppEmojiFallbackKey> = {
	gate: 'wave',
	verifyLink: 'shield',
	verifyImage: 'eye',
	verified: 'success',
	verifyWrong: 'error',
	verifyRest: 'hourglass',
	verifyExpired: 'clock',
	verifyDown: 'hourglass',
	verifyAlready: 'success',
	verifyWait: 'clock',
	reviewSent: 'success',
	reviewAlert: 'user',
	reviewDm: 'party',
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

const NEVER_ASKS = '시루는 비밀번호나 QR 코드를 묻지 않아요';

const button = (id: string, label: string, style = ButtonStyle.Secondary) => new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style);
const buttonRow = (...buttons: ButtonBuilder[]) => new ActionRowBuilder<ButtonBuilder>().addComponents(buttons);
const buttonLabel = (key: SecurityMessageKey, message: SecurityMessage | undefined): string => message?.buttonLabel || SECURITY_MESSAGES[key].button!;

const payload = (container: ContainerBuilder): MessageCreateOptions => ({
	components: [container],
	flags: [MessageFlags.IsComponentsV2],
	allowedMentions: { parse: [] }
});

export function card(
	key: SecurityMessageKey,
	message: SecurityMessage | undefined,
	variables: SecurityVariables,
	fixedLines: readonly string[] = []
): ContainerBuilder {
	const template = message?.text ?? SECURITY_MESSAGES[key].text.replace(/^(#+ )?/, `$1${emoji(HEADING_EMOJI[key])} `);
	const container = createContainer(message?.accentColor);
	if (!message?.accentColor && WARN_MESSAGES.has(key)) container.setAccentColor(WARN_COLOR);
	const text = [renderSecurityText(template, variables), ...fixedLines].join('\n');
	return container.addTextDisplayComponents((display) => display.setContent(text));
}

function alertView(alert: SecurityAlert): ContainerBuilder {
	const { action, punished, incidentId } = alert;
	const created = SnowflakeUtil.timestampFrom(alert.userId);
	const fixed = [
		...(punished ? [] : [`${emoji('error')} **${FAILED[action]}** 시루 권한과 역할 순서를 확인해 주세요.`]),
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

/** The DM carries the bot's name, so words the server wrote are marked as theirs. */
const writtenBy = (server: string, message: SecurityMessage | undefined): string[] =>
	message ? [`-# ${server} 서버 운영진이 쓴 안내예요. ${NEVER_ASKS}`] : [];

export const securityMessages: SecurityMessagePort & VerificationMessagePort = {
	gate: ({ guildName, roleId, message }) =>
		payload(
			card('gate', message, { '{서버}': escapeText(guildName), '{역할}': `<@&${roleId}>` }, [`-# ${NEVER_ASKS}`]).addActionRowComponents(
				buttonRow(
					button(verifyId.encode('start'), buttonLabel('gate', message), ButtonStyle.Primary),
					button(verifyId.encode('help'), '인증이 안 돼요')
				)
			)
		),
	reviewAlert: ({ guildName, member, days, settings }) => {
		const message = settings.messages.reviewAlert;
		return payload(
			card('reviewAlert', message, {
				'{유저}': `<@${member.id}>`,
				'{유저이름}': escapeText(member.name),
				'{서버}': escapeText(guildName),
				'{일수}': String(days)
			}).addActionRowComponents(
				buttonRow(
					button(verifyId.encode('approve', { userId: member.id }), buttonLabel('reviewAlert', message), ButtonStyle.Primary),
					button(verifyId.encode('kick', { userId: member.id }), '내보내기', ButtonStyle.Danger)
				)
			)
		);
	},
	reviewDm: ({ guildName, member, settings }) => {
		const server = escapeText(guildName);
		const message = settings.messages.reviewDm;
		return payload(card('reviewDm', message, { '{유저이름}': escapeText(member.name), '{서버}': server }, writtenBy(server, message)));
	},
	alert: (alert) => payload(alertView(alert)),
	dm: ({ kind, guildName, userName, action, message }) => {
		const server = escapeText(guildName);
		return payload(
			card(
				kind === 'trap' ? 'trapDm' : 'spamDm',
				message,
				{ '{유저이름}': escapeText(userName), '{서버}': server, '{조치}': TOLD[action] },
				writtenBy(server, message)
			)
		);
	},
	trapWarning: ({ guildName, action, message }) =>
		payload(card('trapWarning', message, { '{서버}': escapeText(guildName), '{조치}': WARNED[action] }))
};

/** Links in deleted spam stay readable but cannot be pressed. */
const defuse = (content: string): string => escapeText(content.replace(/https?:\/\//gi, '')).replace(/\.(?=[a-z]{2,})/gi, '[.]');

export function evidenceView(evidence: readonly Evidence[]): ContainerBuilder {
	if (evidence.length === 0) return notice(`${emoji('scroll')} 볼 수 있는 글이 없어요.`);
	const lines = [...new Set(evidence.map(({ content }) => content.replace(/\s+/g, ' ').trim()))];
	const shown = lines.slice(0, EVIDENCE_LINES).map((line) => `> ${defuse(truncateText(line, EVIDENCE_LINE_LENGTH))}`);
	const hidden = evidence.length - shown.length;
	return notice(
		[
			`### ${emoji('scroll')} 지운 글 ${evidence.length}개`,
			...shown,
			`-# ${hidden > 0 ? `겹치거나 더 있는 글 ${hidden}개는 뺐어요. ` : ''}지운 글은 ${SECURITY_EVIDENCE_DAYS}일 뒤에 사라져요`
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

const CAPTCHA_FILE = 'captcha.png';

function screenButtons(screen: VerifyScreen, label: string): ButtonBuilder[] {
	switch (screen.key) {
		case 'verifyLink':
			return [new ButtonBuilder().setURL(screen.link!.url).setLabel(label).setStyle(ButtonStyle.Link)];
		case 'verifyImage':
			return [
				button(verifyId.encode('answer'), label, ButtonStyle.Primary),
				button(verifyId.encode('start'), '다른 그림'),
				button(verifyId.encode('help'), '그림을 볼 수 없어요')
			];
		case 'verifyWrong':
		case 'verifyExpired':
		case 'verifyDown':
			return [button(verifyId.encode('start'), label, ButtonStyle.Primary)];
		case 'verifyRest':
		case 'verifyWait':
			return [button(verifyId.encode('help'), label, ButtonStyle.Primary)];
		default:
			return [];
	}
}

/** A private screen of the verification, with the picture it may carry. */
export function verifyScreenPayload(screen: VerifyScreen, settings: SecuritySettings) {
	const { key, link, image } = screen;
	const message = settings.messages[key];
	const variables = {
		...screen.variables,
		'{유저이름}': escapeText(screen.variables['{유저이름}'] ?? ''),
		'{서버}': escapeText(screen.variables['{서버}'] ?? '')
	};
	const fixed = link
		? [`-# 나만 쓸 수 있는 링크예요. 한 번만 쓸 수 있고 <t:${Math.floor(link.expiresAt / 1000)}:R>에 만료돼요. 끝나면 이 화면이 바뀌어요`]
		: [];
	const container = card(key, message, variables, fixed);
	if (image) {
		container.addMediaGalleryComponents(
			new MediaGalleryBuilder().addItems(
				new MediaGalleryItemBuilder().setURL(`attachment://${CAPTCHA_FILE}`).setDescription('찌그러진 글자 5개가 적힌 그림')
			)
		);
	}
	const buttons = screenButtons(screen, SECURITY_MESSAGES[key].button ? buttonLabel(key, message) : '');
	if (buttons.length > 0) container.addActionRowComponents(buttonRow(...buttons));
	return {
		components: [container],
		flags: [MessageFlags.IsComponentsV2] as const,
		allowedMentions: { parse: [] },
		// The picture of the screen before this one goes away.
		attachments: [],
		files: image ? [{ attachment: image, name: CAPTCHA_FILE }] : []
	};
}

export function reviewDoneView(kind: 'approved' | 'kicked', staffId: string, userId: string, roleId?: string): ContainerBuilder {
	return notice(
		kind === 'approved'
			? `### ${emoji('success')} 들여보냈어요\n<@${staffId}> 님이 확인하고 <@${userId}> 님에게 <@&${roleId}> 역할을 줬어요.`
			: `### ${emoji('success')} 내보냈어요\n<@${staffId}> 님이 <@${userId}> 님을 서버에서 내보냈어요.`
	);
}

export function kickConfirmView(userId: string, messageId: string): ContainerBuilder {
	return notice(
		`### ${emoji('warning')} <@${userId}> 님을 내보낼까요?\n초대 링크가 있으면 다시 들어올 수 있어요.`,
		WARN_COLOR
	).addActionRowComponents(
		buttonRow(
			button(verifyId.encode('kickYes', { userId, messageId }), '내보내기', ButtonStyle.Danger),
			button(verifyId.encode('kickNo'), '그대로 두기')
		)
	);
}
