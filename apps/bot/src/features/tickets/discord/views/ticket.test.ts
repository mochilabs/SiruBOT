import { ChannelType, ComponentType } from 'discord.js';
import { TICKET_CONFIG_DEFAULTS } from '@sirubot/utils/ticket';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setConfigForTesting } from '../../../../lib/config.ts';
import { makeTestConfig } from '../../../../lib/config.testing.ts';
import { ticketPanelView, ticketSettingsView, type TicketSettingsProps } from './ticket.ts';

const PROPS: TicketSettingsProps = {
	guildId: '1',
	enabled: true,
	targetChannelId: '100000000000000010',
	currentChannelId: '100000000000000010',
	isTicketChannel: false
};

const channelMenu = (props: Partial<TicketSettingsProps>) => {
	const rows = ticketSettingsView({ ...PROPS, ...props }).toJSON().components as Array<{ components?: Array<Record<string, unknown>> }>;
	return rows.flatMap((row) => row.components ?? []).find((component) => component.type === ComponentType.ChannelSelect);
};

beforeEach(() => setConfigForTesting(makeTestConfig()));
afterEach(() => setConfigForTesting(null));

describe('티켓 화면', () => {
	it('올릴 채널을 따로 골랐을 때만 메뉴에 그 채널이 보여요', () => {
		expect(channelMenu({})?.default_values).toBeUndefined();
		expect(channelMenu({ targetChannelId: '100000000000000020' })).toMatchObject({
			channel_types: [ChannelType.GuildText, ChannelType.GuildAnnouncement],
			default_values: [{ id: '100000000000000020', type: 'channel' }]
		});
	});

	it('바꾸지 않은 패널은 새 기본 문구를 보여줘요', () => {
		const text = JSON.stringify(ticketPanelView(TICKET_CONFIG_DEFAULTS).components[0].toJSON());
		expect(text).toContain('문의하기');
		expect(text).toContain('버튼을 누르면 스태프와 나만 보는 채널이 열려요.');
	});
});
