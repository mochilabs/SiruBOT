import { NextResponse } from "next/server";
import { z } from "zod";

import { createGuildApiHandler } from "@/lib/api-handler";
import { requestTicketClose } from "@/lib/data-api/ticket";
import { db } from "@/lib/db";
import { READ_RATE, WRITE_RATE } from "@/lib/rate-limit";

const forceCloseSchema = z.object({
	ticketId: z.string().trim().min(1, "티켓 ID를 입력해 주세요.").max(64),
	reason: z.string().trim().max(200).optional(),
});

export const GET = createGuildApiHandler({
	role: "manage",
	rate: READ_RATE,
	key: "ticket-list-get",
	handler: async ({ guildId, request }) => {
		const status = new URL(request.url).searchParams.get("status");
		const tickets = await db.ticket.findMany({
			where: { guildId, ...(status === "open" || status === "closed" ? { status } : {}) },
			orderBy: [{ createdAt: "desc" }],
			take: 100,
			select: {
				id: true,
				channelId: true,
				ticketNumber: true,
				ownerId: true,
				status: true,
				claimedById: true,
				closedById: true,
				closeReason: true,
				transcriptKey: true,
				transcribedAt: true,
				createdAt: true,
				closedAt: true
			}
		});
		return NextResponse.json({ tickets });
	}
});

export const POST = createGuildApiHandler({
	role: "manage",
	rate: WRITE_RATE,
	key: "ticket-force-close",
	schema: forceCloseSchema,
	handler: async ({ guildId, data, authz }) => {
		const ticketId = data.ticketId;
		const reason = data.reason || "대시보드에서 마감";

		const ticket = await db.ticket.findFirst({ where: { id: ticketId, guildId }, select: { id: true, status: true } });
		if (!ticket) return NextResponse.json({ error: "티켓을 찾을 수 없어요." }, { status: 404 });
		if (ticket.status !== "open") return NextResponse.json({ error: "이미 마감된 티켓이에요." }, { status: 409 });

		// The bot uploads the transcript, deletes the channel and closes the row in one place.
		const result = await requestTicketClose(guildId, ticketId, authz.userId, reason);
		if (!result.ok) {
			return NextResponse.json(
				{ error: result.error ?? "티켓을 마감하지 못했어요." },
				{ status: result.status >= 400 ? result.status : 502 }
			);
		}
		return NextResponse.json({ ok: true });
	}
});
