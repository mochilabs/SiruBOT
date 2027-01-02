import { beforeEach, describe, expect, it, vi } from "vitest";

const { transaction } = vi.hoisted(() => ({ transaction: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: { $transaction: transaction } }));

import { createScheduledMessage } from "./scheduled-messages";

const guildId = "123456789012345678";
const input = { channelId: "223456789012345678", content: "안녕하세요", runAt: "2099-12-25 09:00", repeat: "none" } as const;

describe("createScheduledMessage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    transaction.mockResolvedValue(undefined);
  });

  it("서버 ID를 역할처럼 쓴 @everyone 멘션은 저장하지 않아요", async () => {
    await expect(
      createScheduledMessage(guildId, "user", { ...input, content: `공지 <@&${guildId}>` }),
    ).rejects.toMatchObject({ code: "invalid" });
    expect(transaction).not.toHaveBeenCalled();
  });

  it("다른 역할 멘션은 그대로 저장해요", async () => {
    await createScheduledMessage(guildId, "user", { ...input, content: "공지 <@&323456789012345678>" });
    expect(transaction).toHaveBeenCalledOnce();
  });
});
