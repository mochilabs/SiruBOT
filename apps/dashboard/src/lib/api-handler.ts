import { NextResponse } from "next/server";
import { z } from "zod";

import {
	authorizeDashboardAdmin,
	authorizeGuildManage,
	authorizeGuildMember,
	type AuthorizeResult,
	authorizeUser,
	deniedGuildManage,
	deniedGuildMember,
	deniedUser,
	type UserAuthorizeResult,
} from "@/lib/api-guards";
import { isGuildInstalled } from "@/lib/guild-installed";
import { bodyTooLargeResponse, DEFAULT_MAX_BODY_BYTES, limitBody } from "@/lib/limited-body";
import { guardRateLimit, rateKey as buildRateKey, type RateRule } from "@/lib/rate-limit";
import { type ApiBodyType,verifyRequestBodyType } from "@/lib/request-body-type";
import { verifySameOrigin } from "@/lib/request-origin";
import { parseSettingBody } from "@/lib/schemas";
import { reportRouteError } from "@/lib/sentry";

export type ApiRouteRole = "manage" | "member" | "user" | "admin";

type AuthzOk<R extends ApiRouteRole> = R extends "manage" | "member" ? Extract<AuthorizeResult, { ok: true }> : Extract<UserAuthorizeResult, { ok: true }>;

type GuildId<R extends ApiRouteRole> = R extends "manage" | "member" ? string : never;

type DataOf<S> = S extends z.ZodType ? z.infer<S> : undefined;

export interface RateKeyInput {
	key: string;
	userId: string;
	guildId: string | null;
	params: Record<string, string>;
}

type RateOptions = { rate: RateRule; key: string; rateKey?: (input: RateKeyInput) => string } | { rate: null; key?: never; rateKey?: never };

export interface ApiHandlerContext<R extends ApiRouteRole, S extends z.ZodType | undefined> {
	request: Request;
	params: Record<string, string>;
	authz: AuthzOk<R>;
	guildId: GuildId<R>;
	data: DataOf<S>;
}

export type ApiHandlerOptions<R extends ApiRouteRole, S extends z.ZodType | undefined> = RateOptions & {
	role: R;
	schema?: S;
	invalidMessage?: string;
	maxBodyBytes?: number;
	bodyType?: ApiBodyType;
	handler: (context: ApiHandlerContext<R, S>) => Response | Promise<Response>;
};

export type ApiRouteHandler = (request: Request, context: { params: Promise<Record<string, string>> }) => Promise<Response>;

function isGuildRole(role: ApiRouteRole): role is "manage" | "member" {
	return role === "manage" || role === "member";
}

async function authorizeRole(role: ApiRouteRole, guildId: string | null): Promise<AuthorizeResult | UserAuthorizeResult> {
	switch (role) {
		case "manage":
			return authorizeGuildManage(guildId ?? "");
		case "member":
			return authorizeGuildMember(guildId ?? "");
		case "user":
			return authorizeUser();
		case "admin":
			return authorizeDashboardAdmin();
	}
}

function deniedResponse(role: ApiRouteRole, authz: Extract<AuthorizeResult, { ok: false }> | Extract<UserAuthorizeResult, { ok: false }>): NextResponse {
	if (role === "manage") return deniedGuildManage(authz);
	if (role === "member") return deniedGuildMember(authz);
	return deniedUser(authz as Extract<UserAuthorizeResult, { ok: false }>);
}

function schemaAllowedKeys(schema: z.ZodType): readonly string[] {
	if (schema instanceof z.ZodObject) return Object.keys(schema.shape);
	if (schema instanceof z.ZodUnion) return [...new Set((schema.options as z.ZodType[]).flatMap(schemaAllowedKeys))];
	throw new TypeError("createGuildApiHandler needs an object schema or a union of them: the keys of any other schema are unknown.");
}

// 삭제는 봇이 나간 서버에서도 남은 데이터를 지울 수 있게 열어 둬요.
function requiresInstalledBot(role: ApiRouteRole, method: string): boolean {
	return role === "manage" && !["GET", "HEAD", "DELETE"].includes(method);
}

function notInstalledResponse(): NextResponse {
	return NextResponse.json({ error: "시루가 아직 이 서버에 없어요. 초대한 뒤 다시 시도해 주세요." }, { status: 409 });
}

export function createGuildApiHandler<R extends ApiRouteRole, S extends z.ZodType | undefined = undefined>(
	options: ApiHandlerOptions<R, S>,
): ApiRouteHandler {
	const allowedKeys = options.schema ? schemaAllowedKeys(options.schema) : [];
	const bodyType: ApiBodyType = options.bodyType ?? "json";
	return async (incoming, context) => {
		const originDenied = verifySameOrigin(incoming);
		if (originDenied) return originDenied;

		const params = await context.params;
		const guildId: string | null = isGuildRole(options.role) ? params.id : null;

		const authz = await authorizeRole(options.role, guildId);
		if (!authz.ok) return deniedResponse(options.role, authz);

		if (options.rate !== null) {
			const bucketKey = options.rateKey
				? options.rateKey({ key: options.key, userId: authz.userId, guildId, params })
				: guildId !== null
					? buildRateKey(options.key, authz.userId, guildId)
					: buildRateKey(options.key, authz.userId);
			const limited = await guardRateLimit(bucketKey, options.rate);
			if (limited) return limited;
		}

		const failed = (error: unknown): NextResponse => {
			reportRouteError(error, {
				key: String(options.key ?? ''),
				role: options.role,
				guildId,
				userId: authz.userId ?? '',
			});
			return NextResponse.json({ error: "요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요." }, { status: 500 });
		};

		if (guildId !== null && requiresInstalledBot(options.role, incoming.method)) {
			try {
				if (!(await isGuildInstalled(guildId))) return notInstalledResponse();
			} catch (error) {
				return failed(error);
			}
		}

		const mediaDenied = verifyRequestBodyType(incoming, bodyType);
		if (mediaDenied) return mediaDenied;

		const { request, exceeded } = limitBody(incoming, options.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES);
		if (exceeded()) return bodyTooLargeResponse();

		let data: unknown = undefined;
		if (options.schema) {
			const parsed = await parseSettingBody(request, options.schema, allowedKeys, options.invalidMessage);
			if (!parsed.ok) return exceeded() ? bodyTooLargeResponse() : parsed.response;
			data = parsed.data;
		}

		let handlerResult: Response;
		try {
			handlerResult = await options.handler({
				request,
				params,
				authz,
				guildId,
				data,
			} as unknown as ApiHandlerContext<R, S>);
		} catch (error) {
			return failed(error);
		}
		return exceeded() ? bodyTooLargeResponse() : handlerResult;
	};
}
