import type { SecurityStatus, SecurityTrapRequest } from "@sirubot/utils/security";

import { forwardDataApiPost } from "./client";

type TrapRequest = Omit<SecurityTrapRequest, "requestId">;
export type SecurityTrapApiResult = { ok: true; status: SecurityStatus } | { ok: false; error: string | null; httpStatus: number };

export async function requestSecurityTrap(request: TrapRequest): Promise<SecurityTrapApiResult> {
	const result = await forwardDataApiPost<{ ok: true; status: SecurityStatus }>("/v1/internal/security/trap", request);
	return result.ok ? { ok: true, status: result.data.status } : { ok: false, error: result.message ?? null, httpStatus: result.status };
}
