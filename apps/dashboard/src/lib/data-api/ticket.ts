import { forwardDataApiPost } from "./client";

export interface TicketCloseApiResult {
	ok: boolean;
	error: string | null;
	status: number;
}

/** Closes a ticket through the bot (transcript, channel delete and DB state stay consistent). */
export async function requestTicketClose(
	guildId: string,
	ticketId: string,
	userId: string,
	reason?: string,
): Promise<TicketCloseApiResult> {
	const result = await forwardDataApiPost<{ ok: true }>(
		"/v1/internal/ticket/close",
		{ guildId, ticketId, userId, ...(reason ? { reason } : {}) },
		{ timeoutMs: 25_000 },
	);
	if (!result.ok) return { ok: false, error: result.message, status: result.status };
	return { ok: true, error: null, status: 200 };
}
