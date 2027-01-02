import { NextResponse } from "next/server";
import { z } from "zod";

import { requestSecurity } from "@/lib/data-api/security";
import { getTurnstileEnv } from "@/lib/env";
import { guardRateLimit, rateKey } from "@/lib/rate-limit";
import { verifyRequestBodyType } from "@/lib/request-body-type";
import { verifySameOrigin } from "@/lib/request-origin";
import { checkTurnstile } from "@/lib/turnstile";
import { claimVerifySession, readVerifySession, releaseVerifySession } from "@/lib/verify-session";

// The link is the login: it is private, works once and names the member.
const RULE = { limit: 10, windowMs: 60_000 };
const bodySchema = z.object({ response: z.string().min(1).max(2048) });

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });
const EXPIRED = "이 링크는 이미 썼거나 시간이 지났어요. 디스코드에서 인증 버튼을 다시 눌러 주세요.";

export async function POST(request: Request, context: { params: Promise<{ token: string }> }): Promise<NextResponse> {
	const originDenied = verifySameOrigin(request);
	if (originDenied) return originDenied;
	const mediaDenied = verifyRequestBodyType(request, "json");
	if (mediaDenied) return mediaDenied;

	const { token } = await context.params;
	const body = bodySchema.safeParse(await request.json().catch(() => null));
	if (!body.success) return fail("확인을 먼저 마쳐 주세요.", 400);

	const session = await readVerifySession(token);
	if (!session?.usable) return fail(EXPIRED, 410);
	const limited = await guardRateLimit(rateKey("verify", session.id), RULE);
	if (limited) return limited;

	const turnstile = getTurnstileEnv();
	const outcome = turnstile ? await checkTurnstile(turnstile.secretKey, body.data.response) : "unavailable";
	if (outcome === "unavailable") return fail("지금은 확인할 수 없어요. 몇 분 뒤에 다시 시도해 주세요.", 503);
	if (outcome === "failed") return fail("확인하지 못했어요. 다시 한번 해 주세요.", 403);

	if (!(await claimVerifySession(session.id))) return fail(EXPIRED, 410);
	const result = await requestSecurity({ guildId: session.guildId, op: "verified", userId: session.userId });
	if (!result.ok) {
		await releaseVerifySession(session.id);
		return fail(result.error ?? "디스코드에 알리지 못했어요. 잠시 후 다시 눌러 주세요.", 502);
	}
	return NextResponse.json({ ok: true });
}
