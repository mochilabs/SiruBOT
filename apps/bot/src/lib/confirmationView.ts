import { ButtonBuilder, ButtonStyle } from 'discord.js';
import { confirmId } from './confirmationId.ts';
import { notice } from './notice.ts';

export interface ConfirmSection {
	heading?: string;
	text?: string;
	bullets?: readonly string[];
}

export interface ConfirmOptions {
	title: string;
	body: string | readonly ConfirmSection[];
	summary?: string;
	acknowledgement?: string;
	confirmLabel?: string;
	cancelLabel?: string;
	confirmStyle?: 'danger' | 'primary' | 'success';
	accentColor?: number;
	timeoutMs?: number;
}

export const CONFIRM_DEFAULT_TIMEOUT_MS = 60_000;
export const CONFIRM_MAX_TIMEOUT_MS = 120_000;
const CONFIRM_TEXT_MAX_CHARS = 3_800;

const BUTTON_STYLES = { danger: ButtonStyle.Danger, primary: ButtonStyle.Primary, success: ButtonStyle.Success } as const;

export function confirmTimeoutMs(options: ConfirmOptions): number {
	return Math.min(options.timeoutMs ?? CONFIRM_DEFAULT_TIMEOUT_MS, CONFIRM_MAX_TIMEOUT_MS);
}

function renderSection(section: ConfirmSection): string {
	return [section.heading ? `**${section.heading}**` : null, section.text ?? null, ...(section.bullets ?? []).map((line) => `- ${line}`)]
		.filter((line): line is string => line !== null)
		.join('\n');
}

export function renderConfirmText(options: ConfirmOptions): string {
	const body = typeof options.body === 'string' ? options.body : options.body.map(renderSection).join('\n\n');
	const seconds = Math.round(confirmTimeoutMs(options) / 1000);
	const footer = `-# ${seconds >= 60 ? `${Math.round(seconds / 60)}분` : `${seconds}초`} 안에 선택해 주세요. 취소하거나 시간이 지나면 변경하지 않아요.`;
	const parts = [`### ${options.title}`, body, options.summary ?? null, options.acknowledgement ? `**${options.acknowledgement}**` : null];
	const text = parts.filter((part): part is string => Boolean(part)).join('\n\n');
	const clipped = text.length > CONFIRM_TEXT_MAX_CHARS ? `${text.slice(0, CONFIRM_TEXT_MAX_CHARS - 1)}…` : text;
	return `${clipped}\n\n${footer}`;
}

export function confirmationContainer(options: ConfirmOptions, ids: { yes: string; no: string }) {
	return notice(renderConfirmText(options), options.accentColor).addActionRowComponents((row) =>
		row.addComponents(
			new ButtonBuilder()
				.setCustomId(ids.yes)
				.setLabel(options.confirmLabel ?? '확인하고 진행')
				.setStyle(BUTTON_STYLES[options.confirmStyle ?? 'danger']),
			new ButtonBuilder()
				.setCustomId(ids.no)
				.setLabel(options.cancelLabel ?? '취소')
				.setStyle(ButtonStyle.Secondary)
		)
	);
}

export function confirmationView(sessionId: string, title: string, description: string) {
	return confirmationContainer(
		{ title, body: description },
		{ yes: confirmId.encode('yes', { sessionId }), no: confirmId.encode('no', { sessionId }) }
	);
}
