import { NextResponse } from "next/server";

import { createGuildApiHandler } from "@/lib/api-handler";
import { fetchDataApi, postDataApi } from "@/lib/data-api/client";
import { parseUploadedImageFile } from "@/lib/greeting-image";
import { MULTIPART_OVERHEAD_BYTES } from "@/lib/limited-body";
import { READ_RATE, WRITE_RATE } from "@/lib/rate-limit";
import type { BotProfilePatch, BotProfileResponse } from "@/types/bot-profile";

/** 아바타 업로드 상한 — 3MiB 파일이면 data URI로 약 4.2MB, data-api 라우트 한도(8MiB) 안이에요 */
const MAX_AVATAR_BYTES = 3 * 1024 * 1024;
const MAX_NICKNAME_LENGTH = 32;

interface DataApiOk {
  ok: boolean;
}

export const GET = createGuildApiHandler({
  role: "manage",
  rate: READ_RATE,
  key: "bot-profile-get",
  handler: async ({ guildId }) => {
    const data = await fetchDataApi<BotProfileResponse>(`/v1/bot-profile/${guildId}`);
    if (!data) {
      return NextResponse.json({ error: "봇 프로필 상태를 불러오지 못했어요." }, { status: 502 });
    }

    return NextResponse.json(data);
  },
});

export const PATCH = createGuildApiHandler({
  role: "manage",
  rate: WRITE_RATE,
  key: "bot-profile-patch",
  bodyType: "multipart",
  // 아바타와 배너를 함께 보낼 수 있어요.
  maxBodyBytes: 2 * MAX_AVATAR_BYTES + MULTIPART_OVERHEAD_BYTES,
  handler: async ({ guildId, request }) => {
    const form = await request.formData().catch(() => null);
    if (!form) {
      return NextResponse.json({ error: "요청 형식이 올바르지 않아요." }, { status: 400 });
    }

    const patchBody: BotProfilePatch = { guildId };

    const rawNickname = form.get("nickname");
    if (typeof rawNickname === "string") {
      const nickname = rawNickname.trim();
      if (nickname.length > MAX_NICKNAME_LENGTH) {
        return NextResponse.json(
          { error: `닉네임은 최대 ${MAX_NICKNAME_LENGTH}자까지 입력할 수 있어요.` },
          { status: 400 },
        );
      }
      patchBody.nickname = nickname.length > 0 ? nickname : null;
    }

    const avatarFile = form.get("avatar");
    const avatarReset = form.get("avatarReset");
    if (avatarFile instanceof File && avatarFile.size > 0) {
      const avatar = await parseUploadedImageFile(avatarFile, { maxBytes: MAX_AVATAR_BYTES, allowGif: true });
      if (!avatar.ok) {
        return NextResponse.json({ error: avatar.error }, { status: 400 });
      }
      patchBody.avatar = avatar.dataUri;
    } else if (avatarReset === "1") {
      patchBody.avatar = null;
    }

    const bannerFile = form.get("banner");
    const bannerReset = form.get("bannerReset");
    if (bannerFile instanceof File && bannerFile.size > 0) {
      const banner = await parseUploadedImageFile(bannerFile, { maxBytes: MAX_AVATAR_BYTES, allowGif: true });
      if (!banner.ok) {
        return NextResponse.json({ error: banner.error }, { status: 400 });
      }
      patchBody.banner = banner.dataUri;
    } else if (bannerReset === "1") {
      patchBody.banner = null;
    }

    if (!("nickname" in patchBody) && !("avatar" in patchBody) && !("banner" in patchBody)) {
      return NextResponse.json({ error: "변경된 내용이 없어요." }, { status: 400 });
    }

    const result = await postDataApi<DataApiOk>("/v1/internal/bot-profile/set", patchBody);
    if (result?.ok !== true) {
      return NextResponse.json(
        { error: "시루에게 저장 요청을 전달하지 못했어요. 잠시 후 다시 시도해 주세요." },
        { status: 502 },
      );
    }

    return NextResponse.json({ ok: true });
  },
});
