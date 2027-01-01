import { createContainer, emoji } from '@sirubot/utils';
import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	CollapsibleBuilder,
	CollapsibleItemBuilder,
	StringSelectMenuBuilder,
	TextDisplayBuilder,
	type ContainerBuilder
} from 'discord.js';
import { dashboardButton } from '../../lib/dashboardLink.ts';
import { helpId, type HelpTarget } from '../customIds.ts';
import { changedCommandsButton, HELP_CHANGED_NOTICE } from '../help/commandMigrationGuide.ts';
import {
	HELP_BUTTONS,
	HELP_SECTIONS,
	helpSectionCommandLines,
	helpSectionLines,
	helpSectionNote,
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
const COLLAPSIBLE_MAX_ITEMS = 10;
const COLLAPSIBLE_PLAIN_MAX_CHARS = 100;

export const helpHomeButton = () => new ButtonBuilder().setCustomId(helpId.encode('home')).setLabel('도움말로').setStyle(ButtonStyle.Secondary);

function plainTextClamp(text: string, max = COLLAPSIBLE_PLAIN_MAX_CHARS): string {
	return text
		.replace(/<a?:\w+:\d+>/gu, '')
		.replace(/[*_`~#]/gu, '')
		.replace(/\s+/gu, ' ')
		.trim()
		.slice(0, max);
}

function helpHomeAccordion(ctx: HelpContext): CollapsibleBuilder | null {
	const sections = visibleHelpSections(ctx).slice(0, COLLAPSIBLE_MAX_ITEMS);
	if (sections.length === 0) return null;
	const items: CollapsibleItemBuilder[] = [];
	for (const id of sections) {
		const lines = helpSectionLines(id, ctx);
		if (lines.length === 0) continue;
		const title = plainTextClamp(helpSectionTitle(id, ctx));
		if (!title) continue;
		const commandCount = helpSectionCommandLines(id, ctx).length;
		const description = commandCount > 0 ? plainTextClamp(`명령 안내 ${commandCount}개`) : '';
		const item = new CollapsibleItemBuilder()
			.setLabel(title)
			.setExpanded(false)
			.addTextDisplayComponents(new TextDisplayBuilder().setContent(lines.join('\n').slice(0, 2000)));
		if (description) item.setDescription(description);
		items.push(item);
	}
	return items.length > 0 ? new CollapsibleBuilder().addItems(items) : null;
}

function helpNoteAccordion(note: string): CollapsibleBuilder {
	return new CollapsibleBuilder().addItems(
		new CollapsibleItemBuilder()
			.setLabel('추가 안내')
			.setDescription('우클릭 메뉴와 설정 팁')
			.setExpanded(false)
			.addTextDisplayComponents(new TextDisplayBuilder().setContent(note.slice(0, 2000)))
	);
}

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
			: [`### ${emoji(HELP_SECTIONS[page].icon)} ${helpSectionTitle(page, ctx)}`, ...helpSectionCommandLines(page, ctx)];
	const view = createContainer().addTextDisplayComponents((text) => text.setContent(lines.join('\n')));
	if (page === 'home') {
		const accordion = helpHomeAccordion(ctx);
		if (accordion) view.addCollapsibleComponents(accordion);
	} else {
		const note = helpSectionNote(page, ctx);
		if (note) view.addCollapsibleComponents(helpNoteAccordion(note));
	}
	view.addActionRowComponents(helpMenu(page, ctx));
	const buttons = helpButtons(page, ctx);
	return buttons.length > 0 ? view.addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(buttons)) : view;
}
