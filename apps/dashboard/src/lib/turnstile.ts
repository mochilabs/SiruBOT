import { z } from "zod";

const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const TIMEOUT_MS = 8_000;
export const TURNSTILE_ACTION = "verify-member";

const responseSchema = z.object({ success: z.boolean(), action: z.string().optional(), "error-codes": z.array(z.string()).default([]) });

/** "failed" is the visitor's to repeat; "unavailable" is ours or Cloudflare's. */
export type TurnstileOutcome = "passed" | "failed" | "unavailable";

const OUR_ERRORS = ["missing-input-secret", "invalid-input-secret", "bad-request", "internal-error"];

export async function checkTurnstile(secretKey: string, response: string): Promise<TurnstileOutcome> {
	try {
		const res = await fetch(SITEVERIFY_URL, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ secret: secretKey, response }),
			signal: AbortSignal.timeout(TIMEOUT_MS),
		});
		const parsed = responseSchema.safeParse(await res.json());
		if (!parsed.success) return "unavailable";
		const { success, action, "error-codes": errors } = parsed.data;
		if (success) return !action || action === TURNSTILE_ACTION ? "passed" : "failed";
		if (errors.some((code) => OUR_ERRORS.includes(code))) {
			console.error(`Turnstile siteverify refused: ${errors.join(", ")}`);
			return "unavailable";
		}
		return "failed";
	} catch (error) {
		console.error("Turnstile siteverify failed:", error instanceof Error ? error.message : error);
		return "unavailable";
	}
}
