import { NextResponse } from "next/server";

import { getTurnstileEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

/** The bot asks this before it hands out a link. */
export const GET = () => NextResponse.json({ turnstile: getTurnstileEnv() !== null });
