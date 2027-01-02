import { DEFAULT_GOODBYE_GREETING, DEFAULT_WELCOME_GREETING, GREETING_IMAGES_TOO_LARGE, type GreetingConfig } from "@sirubot/utils/memberGreeting";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { upsert, findUnique } = vi.hoisted(() => ({ upsert: vi.fn(), findUnique: vi.fn() }));

vi.mock("@/lib/guild-installed", () => ({ isGuildInstalled: async () => true }));
vi.mock("@/lib/api-guards", () => ({
	authorizeGuildManage: async () => ({ ok: true, userId: "user-1" }),
	authorizeGuildMember: vi.fn(),
	authorizeDashboardAdmin: vi.fn(),
	authorizeUser: vi.fn(),
	deniedGuildManage: vi.fn(),
	deniedGuildMember: vi.fn(),
	deniedUser: vi.fn(),
}));
vi.mock("@/lib/rate-limit", async (importOriginal) => ({ ...(await importOriginal<object>()), guardRateLimit: async () => null }));
vi.mock("@/lib/db", () => ({ db: { guild: { upsert, findUnique } } }));
vi.mock("@/lib/data-api/client", () => ({ notifyGuildSettingsChanged: async () => undefined }));

import { PATCH } from "./route";

const params = { params: Promise.resolve({ id: "123456789012345678" }) };
const patch = (body: unknown) => PATCH(new Request("http://localhost/api", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }), params);

function withImages(config: GreetingConfig, lengths: [number, ...number[]]): GreetingConfig {
	const uri = (length: number) => `data:image/png;base64,${"A".repeat(length)}`;
	const [background, ...layers] = lengths;
	return {
		...config,
		image: {
			...config.image!,
			background: { presetId: null, dataUri: uri(background) },
			layers: layers.map((length, index) => ({ id: `img${index}`, type: "image" as const, x: 50, y: 50, width: 100, height: 100, opacity: 1, dataUri: uri(length) })),
		},
	};
}

beforeEach(() => {
	vi.clearAllMocks();
	findUnique.mockResolvedValue(null);
});

describe("인사 카드 저장 API", () => {
	it("한도까지 채운 입장·퇴장 카드를 한 번에 저장해요", async () => {
		const res = await patch({
			welcome: withImages(DEFAULT_WELCOME_GREETING, [1_400_000, 1_400_000, 700_000]),
			goodbye: withImages(DEFAULT_GOODBYE_GREETING, [1_400_000, 1_400_000, 700_000]),
		});
		expect(res.status).toBe(200);
		expect(upsert).toHaveBeenCalledOnce();
	});

	it("이미지 합계가 넘는 카드는 이유와 함께 400이에요", async () => {
		const res = await patch({ welcome: withImages(DEFAULT_WELCOME_GREETING, [1_400_000, 1_400_000, 1_400_000]) });
		expect(res.status).toBe(400);
		expect((await res.json()).error).toContain(GREETING_IMAGES_TOO_LARGE);
		expect(upsert).not.toHaveBeenCalled();
	});
});
