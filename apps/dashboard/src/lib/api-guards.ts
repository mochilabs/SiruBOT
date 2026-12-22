import { NextResponse } from "next/server";

import { isDashboardAdmin } from "@/lib/admin-ids";
import { auth } from "@/lib/auth";
import { resolveCanManage, resolveGuildMembership } from "@/lib/guild-permissions";
import { guardRateLimit, GUILD_ACCESS_RATE, rateKey } from "@/lib/rate-limit";
import { getSessionAccessToken } from "@/lib/session-token";

export type AuthorizeResult =
  | { ok: true; token: string; userId: string }
  | { ok: false; status: 401 | 403 | 429 | 502 };

// 서버 ID를 바꿔 가며 보내도 한도가 나뉘지 않게, 권한 확인 전에 사용자 단위로 세요.
async function exceedsAccessRate(userId: string): Promise<boolean> {
  return (await guardRateLimit(rateKey("guild-access", userId), GUILD_ACCESS_RATE)) !== null;
}

export async function authorizeGuildManage(
  guildId: string,
): Promise<AuthorizeResult> {
  const session = await auth();
  if (!session?.user?.id) return { ok: false, status: 401 };
  const accessToken = await getSessionAccessToken();
  if (!accessToken) return { ok: false, status: 401 };
  if (await exceedsAccessRate(session.user.id)) return { ok: false, status: 429 };

  const result = await resolveCanManage(accessToken, session.user.id, guildId);
  if (result.status === "invalid-token") return { ok: false, status: 401 };
  if (result.status === "unavailable")
    return { ok: false, status: 502 };
  if (!result.manageable) return { ok: false, status: 403 };
  return { ok: true, token: accessToken, userId: session.user.id };
}

export async function authorizeGuildMember(
  guildId: string,
): Promise<AuthorizeResult> {
  const session = await auth();
  if (!session?.user?.id) return { ok: false, status: 401 };
  const accessToken = await getSessionAccessToken();
  if (!accessToken) return { ok: false, status: 401 };
  if (await exceedsAccessRate(session.user.id)) return { ok: false, status: 429 };

  const result = await resolveGuildMembership(
    accessToken,
    session.user.id,
    guildId,
  );
  if (result.status === "invalid-token") return { ok: false, status: 401 };
  if (result.status === "unavailable") return { ok: false, status: 502 };
  if (!result.isMember) return { ok: false, status: 403 };
  return { ok: true, token: accessToken, userId: session.user.id };
}

export function deniedGuildManage(authz: Extract<
  AuthorizeResult,
  { ok: false }
>): NextResponse {
  const messages: Record<401 | 403 | 429 | 502, string> = {
    401: "로그인이 필요해요.",
    403: "서버 관리 권한이 없어요.",
    429: "요청이 너무 많아요. 잠시 후 다시 시도해 주세요.",
    502: "Discord 연결이 불안정해서 권한을 확인하지 못했어요. 잠시 후 다시 시도해 주세요.",
  };
  return NextResponse.json({ error: messages[authz.status] }, { status: authz.status });
}

export function deniedGuildMember(authz: Extract<AuthorizeResult, { ok: false }>): NextResponse {
  const messages: Record<401 | 403 | 429 | 502, string> = {
    401: "로그인이 필요해요.",
    403: "서버 멤버만 사용할 수 있어요.",
    429: "요청이 너무 많아요. 잠시 후 다시 시도해 주세요.",
    502: "Discord 연결이 불안정해서 멤버인지 확인하지 못했어요. 잠시 후 다시 시도해 주세요.",
  };
  return NextResponse.json({ error: messages[authz.status] }, { status: authz.status });
}

export type UserAuthorizeResult =
  | { ok: true; userId: string }
  | { ok: false; status: 401 | 403 };

export async function authorizeUser(): Promise<UserAuthorizeResult> {
  const session = await auth();
  if (!session?.user?.id) return { ok: false, status: 401 };
  return { ok: true, userId: session.user.id };
}

export async function authorizeDashboardAdmin(): Promise<UserAuthorizeResult> {
  const session = await auth();
  if (!session?.user?.id) return { ok: false, status: 401 };
  if (!isDashboardAdmin(session.user.id)) return { ok: false, status: 403 };
  return { ok: true, userId: session.user.id };
}

export function deniedUser(authz: Extract<UserAuthorizeResult, { ok: false }>): NextResponse {
  const messages: Record<401 | 403, string> = {
    401: "로그인이 필요해요.",
    403: "권한이 없어요.",
  };
  return NextResponse.json({ error: messages[authz.status] }, { status: authz.status });
}
