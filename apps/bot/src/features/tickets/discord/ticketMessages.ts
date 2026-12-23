import { MessageFlags } from 'discord.js';
import { notice } from '../../../lib/notice.ts';
import type { TicketMessagePort } from '../application/ticketService.ts';
import { ticketPanelView, ticketWelcomeView } from './views/ticket.ts';

export const ticketMessages: TicketMessagePort = {
	panel: (config) => ticketPanelView(config),
	welcome: (ticket, options) => ticketWelcomeView(ticket, options),
	notice: (message) => ({ components: [notice(message)], flags: [MessageFlags.IsComponentsV2] })
};
