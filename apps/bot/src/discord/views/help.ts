import { createContainer, emoji } from '@sirubot/utils';
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder, type ContainerBuilder } from 'discord.js';
import { dashboardButton } from '../../lib/dashboardLink.ts';
import { helpId, type HelpTarget } from '../customIds.ts';
import { changedCommandsButton, HELP_CHANGED_NOTICE } from '../help/commandMigrationGuide.ts';
import {
	HELP_BUTTONS,
	HELP_SECTIONS,
	helpSectionLines,
	helpSectionTitle,
	mention,
	visibleHelpButtons,
	visibleHelpSections,
	type HelpContext,
	type HelpPage
} from '../help/helpCatalog.ts';

export const HELP_MENU_PRIVACY = 'privacy';
export const HELP_MENU_INFO = 'info';

const HOME_BUTTONS = ['song-search', 'player'] as const satisfies readonly HelpTarget[];

export const helpHomeButton = () => new ButtonBuilder().setCustomId(helpId.encode('home')).setLabel('도움말로').setStyle(ButtonStyle.Secondary);

function helpMenu(page: HelpPage, ctx: HelpContext): ActionRowBuilder<StringSelectMenuBuilder> {
	const select = new StringSelectMenuBuilder().setCustomId(helpId.encode('category')).setPlaceholder('하고 싶은 일을 골라요');
	if (page !== 'home') select.addOptions({ label: '처음 화면', value: 'home', emoji: emoji('house') });
	select.addOptions(
		visibleHelpSections(ctx).map((id) => ({
			label: helpSectionTitle(id, ctx),
			value: id,
			emoji: emoji(HELP_SECTIONS[id].icon),
			default: id === page
		}))
	);
	if (ctx.available.has('privacy')) select.addOptions({ label: '내 정보 보기와 지우기', value: HELP_MENU_PRIVACY, emoji: emoji('lock') });
	if (ctx.available.has('ping')) select.addOptions({ label: '봇 정보와 초대', value: HELP_MENU_INFO, emoji: emoji('robot') });
	return new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(select);
}

function homeLines(ctx: HelpContext): string[] {
	const lines: string[] = [HELP_CHANGED_NOTICE];
	if (visibleHelpButtons(['song-search'], ctx).length > 0) lines.push('음성 채널에 들어간 뒤 **노래 찾기**를 눌러 보세요.');
	else if (ctx.available.has('play')) lines.push(`서버의 음성 채널에 들어간 뒤 ${mention('play', ctx)}으로 노래를 틀어 보세요.`);
	else lines.push('아래에서 하고 싶은 일을 골라 보세요.');
	if (ctx.answersMentions) lines.push('저를 멘션해서 말로 시켜도 돼요.');
	return lines;
}

function helpButtons(page: HelpPage, ctx: HelpContext): ButtonBuilder[] {
	const targets = visibleHelpButtons(page === 'home' ? HOME_BUTTONS : HELP_SECTIONS[page].buttons, ctx);
	const buttons = targets.map((target, index) =>
		new ButtonBuilder()
			.setCustomId(helpId.encode('open', { target }))
			.setLabel(HELP_BUTTONS[target].label)
			.setEmoji(emoji(HELP_BUTTONS[target].icon))
			.setStyle(index === 0 ? ButtonStyle.Primary : ButtonStyle.Secondary)
	);
	if (page === 'home') return [...buttons, changedCommandsButton()];
	const dashboard = page === 'admin' && ctx.guildId ? dashboardButton(ctx.guildId, 'home', '대시보드 열기') : null;
	return dashboard ? [...buttons, dashboard.setEmoji(emoji('globe'))] : buttons;
}

export function helpView(page: HelpPage, ctx: HelpContext): ContainerBuilder {
	const lines =
		page === 'home'
			? [`### ${emoji('music_note')} 안녕하세요, 시루예요!`, ...homeLines(ctx)]
			: [`### ${emoji(HELP_SECTIONS[page].icon)} ${helpSectionTitle(page, ctx)}`, ...helpSectionLines(page, ctx)];
	const view = createContainer()
		.addTextDisplayComponents((text) => text.setContent(lines.join('\n')))
		.addActionRowComponents(helpMenu(page, ctx));
	const buttons = helpButtons(page, ctx);
	return buttons.length > 0 ? view.addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(buttons)) : view;
}
