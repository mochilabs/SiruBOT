import { container } from '@sapphire/framework';
import { ticketCloseRpc } from '@sirubot/utils';
import { AppError } from '../../../lib/appError.ts';
import { createRedisResponder, type RedisBinding } from '../../../lib/redisResponder.ts';

export function createTicketCloseResponder(): RedisBinding {
	return createRedisResponder(ticketCloseRpc, async ({ guild, request }) => {
		const ticket = await container.db.ticket.findFirst({
			where: { id: request.ticketId, guildId: guild.id },
			select: { id: true, channelId: true, status: true }
		});
		if (!ticket) throw new AppError('not_found', '티켓을 찾을 수 없어요.');
		if (ticket.status !== 'open') throw new AppError('conflict', '이미 닫은 티켓이에요.');

		const member = await guild.members.fetch(request.userId).catch(() => null);
		if (!member) throw new AppError('not_found', '이 서버의 멤버만 티켓을 닫을 수 있어요.');

		// The dashboard already checked guild management, so don't re-apply the staff-only rule.
		const result = await container.ticketService.closeTicket(guild, ticket.channelId, member, request.reason, { trusted: true });
		if (!result.ok) throw new AppError('conflict', result.reason);
		return {};
	});
}
