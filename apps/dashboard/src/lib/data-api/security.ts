import type { SecurityRequest,SecurityStatus } from "@sirubot/utils/security";

import { forwardDataApiPost } from "./client";

type TrapRequest = Omit<SecurityRequest, "requestId">;
export type SecurityApiResult = { ok: true; status: SecurityStatus } | { ok: false; error: string | null; httpStatus: number };

export async function requestSecurity(request: TrapRequest): Promise<SecurityApiResult> {
	const result = await forwardDataApiPost<{ ok: true; status: SecurityStatus }>("/v1/internal/security", request);
	return result.ok ? { ok: true, status: result.data.status } : { ok: false, error: result.message ?? null, httpStatus: result.status };
}
