import { emoji, WARN_COLOR } from '@sirubot/utils';
import {
	SECURITY_MESSAGE_KEYS,
	SECURITY_MESSAGE_MAX_LENGTH,
	SECURITY_MESSAGES,
	SECURITY_VARIABLES,
	SPAM_ACTION_OPTIONS,
	SPAM_LEVEL_OPTIONS,
	TRAP_ACTION_OPTIONS,
	VERIFY_METHOD_OPTIONS,
	VERIFY_MIN_DAYS_OPTIONS,
	type SecurityMessageKey,
	type SecuritySettings,
	type SecurityStatus
} from '@sirubot/utils/security';
import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	ChannelSelectMenuBuilder,
	ChannelType,
	ColorPickerBuilder,
	LabelBuilder,
	ModalBuilder,
	RoleSelectMenuBuilder,
	SectionBuilder,
	StringSelectMenuBuilder,
	TextDisplayBuilder,
	TextInputBuilder,
	TextInputStyle,
	type ContainerBuilder,
	type OverflowMenuBuilder
} from 'discord.js';
import { overflowMenu } from '../../../../lib/overflowMenu.ts';
import { dashboardButton } from '../../../../lib/dashboardLink.ts';
import { notice } from '../../../../lib/notice.ts';
import { truncateText } from '../../../../lib/text.ts';
import { SETTINGS_BACK_ID } from '../../../music/index.ts';
import { MESSAGE_FIELDS, securitySettingsId, type SecurityPage } from '../customIds.ts';
import { onOff } from '../../../../lib/onOff.ts';

export interface SecuritySettingsProps {
	guildId: string;
	settings: SecuritySettings;
	/** The server switched the whole security module off. */
	moduleOff?: boolean;
	/** False when someone deleted the trap channel. */
	trapExists: boolean;
	/** Without the message content intent the bot cannot see links. */
	readsContent: boolean;
	feedback?: string;
	messageKey?: SecurityMessageKey;
	/** Verification is off: what was picked so far. */
	picked?: { channelId: string | null; roleId: string | null };
	turnstileMissing?: boolean;
}

const hexToNumber = (hex: string) => Number.parseInt(hex.slice(1), 16);
const text = (content: string) => new TextDisplayBuilder().setContent(content);
const button = (id: string, label: string, style = ButtonStyle.Secondary) => new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style);
const row = (...buttons: Array<ButtonBuilder | OverflowMenuBuilder | null>) =>
	new ActionRowBuilder<ButtonBuilder | OverflowMenuBuilder>().addComponents(buttons.filter((item) => item !== null));
const offMenu = (page: SecurityPage, label: string) =>
	overflowMenu({ items: [{ label, icon: emoji('stop'), danger: true, to: { customId: securitySettingsId.encode('page', { page }) } }] });
const pageButton = (page: SecurityPage, label: string, style?: ButtonStyle) => button(securitySettingsId.encode('page', { page }), label, style);
const backButton = () => pageButton('home', '보안으로');

const optionLabel = (options: readonly { value: string; label: string }[], value: string) => options.find((option) => option.value === value)!.label;

function select(id: string, options: readonly { value: string; label: string; description?: string }[], current?: string, placeholder?: string) {
	const menu = new StringSelectMenuBuilder()
		.setCustomId(id)
		.addOptions(options.map(({ value, label, description }) => ({ value, label, description, default: value === current })));
	if (placeholder) menu.setPlaceholder(placeholder);
	return new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(menu);
}

const section = (content: string, accessory: ButtonBuilder) =>
	new SectionBuilder().addTextDisplayComponents(text(content)).setButtonAccessory(accessory);
const heading = (feedback: string | undefined, ...lines: Array<string | null>) =>
	notice([feedback, ...lines].filter((line): line is string => Boolean(line)).join('\n'));

const trapOn = ({ settings, trapExists }: SecuritySettingsProps) => settings.trapChannelId !== null && trapExists;

const gateOn = ({ settings }: SecuritySettingsProps) => settings.gateChannelId !== null;

function homeView(props: SecuritySettingsProps): ContainerBuilder {
	const { settings, guildId, feedback } = props;
	const spamOff = settings.spamLevel === 'off';
	const spam = spamOff
		? '꺼짐'
		: `켜짐, ${optionLabel(SPAM_LEVEL_OPTIONS, settings.spamLevel)}, 걸리면 ${optionLabel(SPAM_ACTION_OPTIONS, settings.spamAction)}`;
	const trap = trapOn(props)
		? `켜짐, <#${settings.trapChannelId}>, 걸리면 ${optionLabel(TRAP_ACTION_OPTIONS, settings.trapAction)}`
		: settings.trapChannelId
			? '함정 채널이 없어졌어요. 다시 켜 주세요'
			: '꺼짐';
	const gate = gateOn(props) ? `켜짐, ${optionLabel(VERIFY_METHOD_OPTIONS, settings.gateMethod)}, <#${settings.gateChannelId}>` : '꺼짐';
	const changed = Object.keys(settings.messages).length;
	const active = !spamOff || trapOn(props);
	const channel = new ChannelSelectMenuBuilder()
		.setCustomId(securitySettingsId.encode('alertChannel'))
		.setPlaceholder('알림을 받을 채널을 골라요')
		.setMinValues(0)
		.setMaxValues(1)
		.setChannelTypes(ChannelType.GuildText);
	if (settings.alertChannelId) channel.setDefaultChannels(settings.alertChannelId);
	const paused = props.moduleOff
		? `${emoji('warning')} 보안 기능이 꺼져 있어서 아래 기능이 모두 멈춰 있어요. 설정 첫 화면의 기능 고르기에서 켤 수 있어요.`
		: null;
	return heading(feedback, `### ${emoji('shield')} 보안`, paused)
		.addSectionComponents(
			section(`**새 멤버 인증**\n${gate}`, pageButton('gate', '바꾸기')),
			section(`**도배 차단**\n${spam}${settings.inviteFilter ? ', 초대 링크도 지워요' : ''}`, pageButton('spam', '바꾸기')),
			section(`**허니팟**\n${trap}`, pageButton('trap', '바꾸기')),
			section(`**메시지**\n${changed > 0 ? `${changed}개를 직접 썼어요` : '모두 기본 글이에요'}`, pageButton('messages', '꾸미기'))
		)
		.addTextDisplayComponents(
			text(
				active && !settings.alertChannelId
					? `**알림 채널**\n-# ${emoji('warning')} 정하지 않으면 누가 걸렸는지 볼 수 없어요. 운영진만 보는 채널을 골라 주세요`
					: '**알림 채널**\n-# 운영진만 보는 채널이 좋아요'
			)
		)
		.addActionRowComponents(new ActionRowBuilder<ChannelSelectMenuBuilder>().addComponents(channel))
		.addActionRowComponents(row(button(SETTINGS_BACK_ID, '설정으로'), dashboardButton(guildId, 'security', '대시보드에서 바꾸기')));
}

function gateSelects(
	channelId: string | null,
	roleId: string | null
): [ActionRowBuilder<ChannelSelectMenuBuilder>, ActionRowBuilder<RoleSelectMenuBuilder>] {
	const channel = new ChannelSelectMenuBuilder()
		.setCustomId(securitySettingsId.encode('gateChannel', { roleId }))
		.setPlaceholder('인증 안내를 올릴 채널을 골라요')
		.setChannelTypes(ChannelType.GuildText);
	if (channelId) channel.setDefaultChannels(channelId);
	const role = new RoleSelectMenuBuilder()
		.setCustomId(securitySettingsId.encode('gateRole', { channelId }))
		.setPlaceholder('인증하면 줄 역할을 골라요');
	if (roleId) role.setDefaultRoles(roleId);
	return [
		new ActionRowBuilder<ChannelSelectMenuBuilder>().addComponents(channel),
		new ActionRowBuilder<RoleSelectMenuBuilder>().addComponents(role)
	];
}

function gateView(props: SecuritySettingsProps): ContainerBuilder {
	const { settings, feedback, guildId, turnstileMissing } = props;
	const on = gateOn(props);
	const channelId = on ? settings.gateChannelId : (props.picked?.channelId ?? null);
	const roleId = (on ? null : props.picked?.roleId) ?? settings.gateRoleId;
	const [channelRow, roleRow] = gateSelects(channelId, roleId);
	const view = heading(
		feedback,
		`### ${emoji('key')} 보안, 새 멤버 인증`,
		on ? null : '새 멤버가 사람인지 확인하고 역할을 줘요.',
		'-# 다른 채널은 이 역할만 볼 수 있게 채널 권한을 직접 바꿔 주세요'
	)
		.addTextDisplayComponents(text('**인증 안내를 올릴 채널**'))
		.addActionRowComponents(channelRow)
		.addTextDisplayComponents(text('**인증하면 줄 역할**'))
		.addActionRowComponents(roleRow);
	if (!on) {
		const post = button(
			channelId && roleId ? securitySettingsId.encode('gatePost', { channelId, roleId }) : securitySettingsId.encode('gateRepost'),
			'안내 올리고 켜기',
			ButtonStyle.Primary
		).setDisabled(!channelId || !roleId);
		return view.addActionRowComponents(row(post, backButton()));
	}
	const methods = VERIFY_METHOD_OPTIONS.filter(({ value }) => value !== 'turnstile' || !turnstileMissing || settings.gateMethod === 'turnstile');
	const days = VERIFY_MIN_DAYS_OPTIONS.map((option) => ({ ...option, value: String(option.value) }));
	return view
		.addTextDisplayComponents(text('**인증 방식**'))
		.addActionRowComponents(select(securitySettingsId.encode('gateMethod'), methods, settings.gateMethod))
		.addTextDisplayComponents(text('**바로 인증할 수 있는 계정**'))
		.addActionRowComponents(select(securitySettingsId.encode('gateMinDays'), days, String(settings.gateMinDays)))
		.addActionRowComponents(
			row(
				button(securitySettingsId.encode('gateRepost'), '안내 다시 올리기'),
				dashboardButton(guildId, 'security', '웹 페이지 꾸미기'),
				backButton(),
				offMenu('gateOff', '인증 끄기')
			)
		);
}

function gateOffView({ settings }: SecuritySettingsProps): ContainerBuilder {
	return notice(
		`### ${emoji('warning')} 새 멤버 인증을 끌까요?\n<#${settings.gateChannelId}>에 올린 안내가 지워지고, 새 멤버는 <@&${settings.gateRoleId}> 역할을 받을 수 없어요.\n이미 인증한 멤버의 역할은 그대로예요.`,
		WARN_COLOR
	).addActionRowComponents(
		row(button(securitySettingsId.encode('gateDisable'), '인증 끄기', ButtonStyle.Danger), pageButton('gate', '그대로 두기'))
	);
}

function spamView({ settings, readsContent, feedback }: SecuritySettingsProps): ContainerBuilder {
	return heading(feedback, `### ${emoji('speech')} 보안, 도배 차단`, '-# 서버 관리 권한이 있는 멤버의 글은 막지 않아요')
		.addTextDisplayComponents(text('**얼마나 빨리 쓰면 도배인가요?**'))
		.addActionRowComponents(select(securitySettingsId.encode('spamLevel'), SPAM_LEVEL_OPTIONS, settings.spamLevel))
		.addTextDisplayComponents(text('**걸리면 어떻게 할까요?**'))
		.addActionRowComponents(select(securitySettingsId.encode('spamAction'), SPAM_ACTION_OPTIONS, settings.spamAction))
		.addSectionComponents(
			section(
				`**다른 서버 초대 링크 지우기**\n${readsContent ? '초대 링크가 든 글을 바로 지워요' : '지금은 시루가 글 내용을 볼 수 없어서 쓸 수 없어요'}`,
				button(
					securitySettingsId.encode('invite', { on: settings.inviteFilter ? 'off' : 'on' }),
					onOff(settings.inviteFilter),
					settings.inviteFilter ? ButtonStyle.Success : ButtonStyle.Secondary
				).setDisabled(!readsContent && !settings.inviteFilter)
			)
		)
		.addActionRowComponents(row(backButton()));
}

function trapNewView({ settings, feedback }: SecuritySettingsProps): ContainerBuilder {
	return heading(
		feedback,
		`### ${emoji('target')} 보안, 허니팟`,
		settings.trapChannelId ? '쓰던 함정 채널이 없어졌어요. 새로 정해 주세요.' : null,
		'아무도 쓰면 안 되는 함정 채널을 두고, 거기에 글을 쓴 스팸 계정을 잡아요.',
		'-# 채널에는 글을 쓰지 말라는 경고가 올라가요. 서버 관리 권한이 있는 멤버는 걸리지 않아요'
	)
		.addActionRowComponents(row(button(securitySettingsId.encode('trapCreate'), '함정 채널 만들기', ButtonStyle.Primary), backButton()))
		.addTextDisplayComponents(text('**이미 있는 채널 쓰기**'))
		.addActionRowComponents(
			new ActionRowBuilder<ChannelSelectMenuBuilder>().addComponents(
				new ChannelSelectMenuBuilder()
					.setCustomId(securitySettingsId.encode('trapPick'))
					.setPlaceholder('함정으로 쓸 채널을 골라요')
					.setChannelTypes(ChannelType.GuildText)
			)
		);
}

export function trapPickView(channelId: string, settings: SecuritySettings): ContainerBuilder {
	const action = optionLabel(TRAP_ACTION_OPTIONS, settings.trapAction);
	return notice(
		`### ${emoji('warning')} <#${channelId}> 채널을 함정으로 쓸까요?\n지금부터 이 채널에 글을 쓰는 멤버는 **${action}** 조치를 받고, 최근 1시간 동안 쓴 글이 지워져요. 대화하던 채널이라면 고르지 마세요.`,
		WARN_COLOR
	).addActionRowComponents(
		row(button(securitySettingsId.encode('trapUse', { channelId }), '함정으로 쓰기', ButtonStyle.Danger), pageButton('trap', '다른 채널 고르기'))
	);
}

function trapView(props: SecuritySettingsProps): ContainerBuilder {
	if (!trapOn(props)) return trapNewView(props);
	const { settings, feedback } = props;
	return heading(feedback, `### ${emoji('target')} 보안, 허니팟`, `허니팟: 켜짐, 함정 채널: <#${settings.trapChannelId}>`)
		.addTextDisplayComponents(text('**걸리면 어떻게 할까요?**'))
		.addActionRowComponents(select(securitySettingsId.encode('trapAction'), TRAP_ACTION_OPTIONS, settings.trapAction))
		.addTextDisplayComponents(text('-# 어느 쪽이든 최근 1시간 동안 쓴 글을 모든 채널에서 지워요'))
		.addActionRowComponents(
			row(button(securitySettingsId.encode('trapRepost'), '경고 다시 올리기'), backButton(), offMenu('trapOff', '허니팟 끄기'))
		);
}

function trapOffView({ settings }: SecuritySettingsProps): ContainerBuilder {
	return notice(
		`### ${emoji('warning')} 허니팟을 끌까요?\n<#${settings.trapChannelId}>에 올린 경고를 지워요. 채널은 그대로 남으니 필요 없으면 직접 지워 주세요.`,
		WARN_COLOR
	).addActionRowComponents(
		row(button(securitySettingsId.encode('trapDisable'), '허니팟 끄기', ButtonStyle.Danger), pageButton('trap', '그대로 두기'))
	);
}

function messagesView({ settings, feedback, messageKey }: SecuritySettingsProps): ContainerBuilder {
	const options = SECURITY_MESSAGE_KEYS.map((key) => ({
		value: key,
		label: SECURITY_MESSAGES[key].label,
		description: `${SECURITY_MESSAGES[key].description}, ${settings.messages[key] ? '직접 씀' : '기본 글'}`
	}));
	const view = heading(
		feedback,
		`### ${emoji('palette')} 보안, 메시지 꾸미기`,
		'시루가 보내는 글과 색을 서버에 맞게 바꿔요.'
	).addActionRowComponents(select(securitySettingsId.encode('message'), options, messageKey, '꾸밀 메시지를 골라요'));
	if (!messageKey) return view.addActionRowComponents(row(backButton()));
	const custom = settings.messages[messageKey];
	const def = SECURITY_MESSAGES[messageKey];
	const content = truncateText(custom?.text ?? def.text, SECURITY_MESSAGE_MAX_LENGTH).replaceAll('```', "'''");
	return view
		.addTextDisplayComponents(
			text(`**지금 글**\n\`\`\`\n${content}\n\`\`\``),
			text(
				[
					`-# 색: ${custom?.accentColor ?? '기본색'}${def.button ? `, 버튼: ${custom?.buttonLabel || def.button}` : ''}`,
					...def.variables.map((variable) => `-# \`${variable}\` ${SECURITY_VARIABLES[variable]}`)
				].join('\n')
			)
		)
		.addActionRowComponents(
			row(
				button(securitySettingsId.encode('messageEdit', { key: messageKey }), '글 고치기', ButtonStyle.Primary),
				button(securitySettingsId.encode('messageReset', { key: messageKey }), '기본으로 되돌리기').setDisabled(!custom),
				backButton()
			)
		);
}

const PAGES: Record<SecurityPage, (props: SecuritySettingsProps) => ContainerBuilder> = {
	home: homeView,
	gate: gateView,
	gateOff: gateOffView,
	spam: spamView,
	trap: trapView,
	trapOff: trapOffView,
	messages: messagesView
};

export const securitySettingsView = (page: SecurityPage, props: SecuritySettingsProps): ContainerBuilder => PAGES[page](props);

export function botPermissionView(status: SecurityStatus): ContainerBuilder {
	const view = notice(
		[
			`### ${emoji('error')} 저에게 권한이 더 필요해요`,
			'이 기능을 켜려면 아래 권한이 있어야 해요. 아직 바뀐 설정은 없어요.',
			...status.missingPermissions.map((label) => `- **${label}**`),
			'-# 권한을 추가한 뒤 다시 골라 주세요. 시루 역할은 막을 멤버의 역할보다 위에 있어야 해요'
		].join('\n'),
		WARN_COLOR
	);
	if (!status.permissionUrl) return view;
	return view.addActionRowComponents(row(new ButtonBuilder().setURL(status.permissionUrl).setLabel('권한 추가하기').setStyle(ButtonStyle.Link)));
}

export function messageModal(key: SecurityMessageKey, settings: SecuritySettings): ModalBuilder {
	const custom = settings.messages[key];
	const def = SECURITY_MESSAGES[key];
	const color = new ColorPickerBuilder().setCustomId(MESSAGE_FIELDS.color).setRequired(false);
	if (custom?.accentColor) color.setDefaultColor(hexToNumber(custom.accentColor));
	const modal = new ModalBuilder()
		.setCustomId(securitySettingsId.encode('messageForm', { key }))
		.setTitle(def.label)
		.addLabelComponents(
			new LabelBuilder()
				.setLabel('글')
				.setDescription(truncateText(`쓸 수 있는 말: ${def.variables.join(' ')}`, 100))
				.setTextInputComponent(
					new TextInputBuilder()
						.setCustomId(MESSAGE_FIELDS.text)
						.setStyle(TextInputStyle.Paragraph)
						.setMaxLength(SECURITY_MESSAGE_MAX_LENGTH)
						.setValue(custom?.text ?? def.text)
				),
			new LabelBuilder().setLabel('색').setDescription('비우면 기본색을 써요').setColorPickerComponent(color)
		);
	if (!def.button) return modal;
	return modal.addLabelComponents(
		new LabelBuilder().setLabel('버튼 글자').setTextInputComponent(
			new TextInputBuilder()
				.setCustomId(MESSAGE_FIELDS.button)
				.setStyle(TextInputStyle.Short)
				.setMaxLength(40)
				.setRequired(false)
				.setPlaceholder(def.button)
				.setValue(custom?.buttonLabel ?? '')
		)
	);
}
