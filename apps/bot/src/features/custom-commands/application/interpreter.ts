import { MessageFlags } from 'discord.js';
import {
	CUSTOM_COMMAND_MAX_ARGS,
	customCommandSpecSchema,
	type CustomCommandAccess,
	type CustomCommandDesign,
	type CustomCommandStep
} from '@sirubot/utils';
import { sleep } from '@sirubot/utils/time';
import type { KeyedTimers } from '../../../lib/keyedTimers.ts';
import { dangerousRolePermission } from '../../../lib/roleAssignability.ts';

export interface CustomCommandSendPayload {
	content?: string;
	components?: unknown[];
	flags?: number[];
	/** @everyone/@here 악용을 막기 위해 멘션 해석을 항상 끕니다. */
	allowedMentions: { parse: [] };
}

interface CustomCommandChannel {
	send(payload: CustomCommandSendPayload): Promise<unknown>;
}

interface CustomCommandTriggerMessage {
	react(emoji: string): Promise<unknown>;
	pin(): Promise<unknown>;
	delete(): Promise<unknown>;
}

interface CustomCommandRoleInfo {
	id: string;
	position: number;
	managed: boolean;
	permissions: bigint;
}

export interface CustomCommandGuildContext {
	botTopRolePosition: number;
	botCanManageRoles: boolean;
	getRole(roleId: string): CustomCommandRoleInfo | null;
}

export interface CustomCommandMemberContext {
	id: string;
	permissions: bigint;
	hasRole(roleId: string): boolean;
	addRole(roleId: string): Promise<unknown>;
	removeRole(roleId: string): Promise<unknown>;
}

export interface CustomCommandContext {
	channel: CustomCommandChannel;
	renderDesign(design: CustomCommandDesign, substitute: (text: string) => string): unknown;
	member: CustomCommandMemberContext;
	guild: CustomCommandGuildContext;
	channelId: string;
	args: string[];
	triggerMessage?: CustomCommandTriggerMessage;
	deleteTimers?: Pick<KeyedTimers, 'set'>;
}

export type CustomCommandRunResult =
	| { kind: 'ok'; sent: number }
	| { kind: 'invalid_spec' }
	| { kind: 'access_denied' }
	| { kind: 'action_failed'; sent: number; stepIndex: number; reason: string };

function sanitizeArg(value: string): string {
	return value.replace(/<@!?\d{17,20}>|<@&\d{17,20}>|<#\d{17,20}>|<a?:\w+:\d{17,20}>/gu, '');
}

function substituteArgs(text: string, args: string[]): string {
	return text.replace(/\{argv(\d+)\}/gu, (_match, digits: string) => {
		const index = Number(digits);
		return index < CUSTOM_COMMAND_MAX_ARGS && args[index] !== undefined ? sanitizeArg(args[index]!) : '';
	});
}

const PERMISSION_BITS: Record<string, bigint> = {
	ManageRoles: 0x10000000n,
	ManageChannels: 0x10n,
	ManageMessages: 0x2000n,
	Administrator: 0x8n
};

const CV2_COMPONENT_LIMIT = 40;
const CV2_TEXT_LIMIT = 4000;
const COLLAPSIBLE_MAX_ITEMS = 10;
const COLLAPSIBLE_CONTENT_MAX_CHARS = 2000;

/**
 * 디자인이 Components V2 한도(컴포넌트 40개, TextDisplay 합계 4000자)를 넘으면 그 이유를 돌려줘요.
 * 개수는 렌더러가 만드는 컴포넌트를 맞춰 세되, 접기 항목 래퍼는 Discord 한도에 들어가지 않으므로 빼요.
 */
function designLimitReason(design: CustomCommandDesign, substitute: (text: string) => string): string | null {
	let components = 1;
	let textChars = 0;
	for (const item of design.items) {
		switch (item.kind) {
			case 'text':
				components++;
				textChars += substitute(item.content).length;
				break;
			case 'separator':
				components++;
				break;
			case 'section':
				components += 3;
				textChars += substitute(item.content).length;
				break;
			case 'media': {
				// 갤러리 항목은 컴포넌트가 아니라 갤러리 안의 이미지 목록이에요.
				components++;
				break;
			}
			case 'collapsible': {
				const entries = item.items.slice(0, COLLAPSIBLE_MAX_ITEMS);
				components += 1 + entries.length;
				for (const entry of entries) {
					const content = substitute(entry.content).slice(0, COLLAPSIBLE_CONTENT_MAX_CHARS);
					textChars += content.trim() ? content.length : '(내용 없음)'.length;
				}
				break;
			}
		}
	}
	if (components > CV2_COMPONENT_LIMIT) return '디자인의 구성 요소가 Discord 한도(40개)를 넘었어요. 항목을 줄여 주세요.';
	if (textChars > CV2_TEXT_LIMIT) return '디자인의 텍스트 합계가 Discord 한도(4000자)를 넘었어요. 항목을 줄여 주세요.';
	return null;
}

function checkAccess(access: CustomCommandAccess | undefined, ctx: CustomCommandContext): string | null {
	if (!access || access.mode === 'everyone') return null;
	if (access.mode === 'roles') {
		return (access.roleIds ?? []).some((roleId) => ctx.member.hasRole(roleId)) ? null : '허용된 역할을 갖고 있지 않아요';
	}
	const required = access.permissions ?? [];
	const all = required.every(
		(permission) => (ctx.member.permissions & (PERMISSION_BITS[permission] ?? 0n)) === (PERMISSION_BITS[permission] ?? 0n)
	);
	return all ? null : '허용된 권한을 갖고 있지 않아요';
}

function checkRoleAction(roleId: string, kind: 'add' | 'remove', ctx: CustomCommandContext): string | null {
	const role = ctx.guild.getRole(roleId);
	if (!role) return '그 역할을 서버에서 찾지 못했어요';
	if (role.managed) return '봇 전용 역할은 변경할 수 없어요';
	// Only granting can escalate; removing a moderator role (e.g. an off-duty command) stays allowed, as in role panels.
	const dangerous = kind === 'add' ? dangerousRolePermission(role.permissions) : null;
	if (dangerous) return `'${dangerous}' 같은 위험 권한이 있는 역할은 변경할 수 없어요`;
	if (!ctx.guild.botCanManageRoles) return '시루에게 역할 관리 권한이 없어요';
	if (role.position >= ctx.guild.botTopRolePosition) return '시루의 역할보다 높은 역할은 변경할 수 없어요';
	return null;
}

interface RunState {
	sent: number;
	failed: { stepIndex: number; reason: string } | null;
}

async function runSteps(steps: readonly CustomCommandStep[], ctx: CustomCommandContext, state: RunState, baseIndex: number): Promise<void> {
	for (const [offset, step] of steps.entries()) {
		const stepIndex = baseIndex + offset;
		if (state.failed) return;

		switch (step.type) {
			case 'delay':
				await sleep(step.seconds * 1000);
				break;
			case 'send_message': {
				const renderedText = step.design ? null : substituteArgs(step.text ?? '', ctx.args);
				if (renderedText !== null) {
					if (!renderedText.trim()) {
						state.failed = { stepIndex, reason: '보낼 메시지가 비어 있어요 (인수를 확인해 주세요)' };
						return;
					}
					if (renderedText.length > 2000) {
						state.failed = { stepIndex, reason: '메시지가 Discord 최대 길이(2000자)를 넘었어요' };
						return;
					}
				}
				if (step.design) {
					const limitReason = designLimitReason(step.design, (text) => substituteArgs(text, ctx.args));
					if (limitReason) {
						state.failed = { stepIndex, reason: limitReason };
						return;
					}
				}
				try {
					if (step.design) {
						await ctx.channel.send({
							components: [ctx.renderDesign(step.design, (text) => substituteArgs(text, ctx.args))],
							flags: [MessageFlags.IsComponentsV2],
							allowedMentions: { parse: [] }
						});
					} else {
						await ctx.channel.send({ content: renderedText!, allowedMentions: { parse: [] } });
					}
					state.sent++;
				} catch {
					state.failed = { stepIndex, reason: '메시지를 보내지 못했어요 (채널이 지워졌거나 권한이 없어졌어요)' };
				}
				break;
			}
			case 'add_role':
			case 'remove_role': {
				const reason = checkRoleAction(step.roleId, step.type === 'add_role' ? 'add' : 'remove', ctx);
				if (reason) {
					state.failed = { stepIndex, reason };
					return;
				}
				try {
					if (step.type === 'add_role') await ctx.member.addRole(step.roleId);
					else await ctx.member.removeRole(step.roleId);
				} catch {
					state.failed = { stepIndex, reason: '역할을 변경하지 못했어요' };
					return;
				}
				break;
			}
			case 'add_reaction': {
				if (!ctx.triggerMessage) {
					state.failed = { stepIndex, reason: '실행 메시지를 찾을 수 없어요' };
					return;
				}
				try {
					await ctx.triggerMessage.react(step.emoji);
				} catch {
					state.failed = { stepIndex, reason: '반응을 추가하지 못했어요' };
					return;
				}
				break;
			}
			case 'pin_message': {
				if (!ctx.triggerMessage) {
					state.failed = { stepIndex, reason: '실행 메시지를 찾을 수 없어요' };
					return;
				}
				try {
					await ctx.triggerMessage.pin();
				} catch {
					state.failed = { stepIndex, reason: '메시지를 고정하지 못했어요. 권한을 확인해 주세요.' };
					return;
				}
				break;
			}
			case 'delete_trigger': {
				const trigger = ctx.triggerMessage;
				if (!trigger) {
					state.failed = { stepIndex, reason: '실행 메시지를 찾을 수 없어요' };
					return;
				}
				// 발사 후 대기 — 지연 삭제가 남은 스텝 진행을 막지 않아요
				const delayMs = step.afterSeconds * 1000;
				const task = () =>
					trigger.delete().then(
						() => undefined,
						() => undefined
					);
				if (ctx.deleteTimers) {
					ctx.deleteTimers.set(`trigger:${ctx.channelId}:${Date.now()}:${Math.random()}`, task, delayMs);
				} else {
					const timer = setTimeout(() => void task(), delayMs);
					timer.unref?.();
				}
				break;
			}
			case 'if': {
				let matched: boolean;
				switch (step.condition.kind) {
					case 'has_role':
						matched = ctx.member.hasRole(step.condition.roleId);
						break;
					case 'channel_match':
						matched = ctx.channelId === step.condition.channelId;
						break;
					case 'arg_matches': {
						const value = ctx.args[step.condition.index];
						matched = value !== undefined && sanitizeArg(value) === step.condition.value;
						break;
					}
				}
				const branch = matched ? step.then : (step.else ?? []);
				await runSteps(branch, ctx, state, stepIndex + 1);
				break;
			}
		}
	}
}

export async function runCustomCommandSpec(rawSpec: unknown, ctx: CustomCommandContext): Promise<CustomCommandRunResult> {
	const parsed = customCommandSpecSchema.safeParse(rawSpec);
	if (!parsed.success) return { kind: 'invalid_spec' };

	const access = parsed.data.version === 2 ? parsed.data.access : undefined;
	const accessReason = checkAccess(access, ctx);
	if (accessReason) return { kind: 'access_denied' };

	const state: RunState = { sent: 0, failed: null };
	await runSteps(parsed.data.steps, ctx, state, 0);
	if (state.failed) return { kind: 'action_failed', sent: state.sent, stepIndex: state.failed.stepIndex, reason: state.failed.reason };
	return { kind: 'ok', sent: state.sent };
}
