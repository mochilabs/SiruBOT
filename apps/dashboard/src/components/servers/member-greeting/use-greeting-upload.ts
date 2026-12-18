import { useCallback, useState } from "react";
import {
  GreetingImage,
  GreetingLayer,
} from "@sirubot/utils/memberGreeting";

import { useToast } from "@/components/ui/toast";
import { toApiError, toError } from "@/lib/api-error";
import { withPending } from "@/lib/with-pending";

import { createImageLayer, loadImage } from "./greeting-draw";
const MAX_UPLOAD_BYTES = 3 * 1024 * 1024;
const ACCEPTED_IMAGE_TYPES = "image/png,image/jpeg,image/webp";
const ACCEPTED_BACKGROUND_TYPES = `${ACCEPTED_IMAGE_TYPES},image/gif`;
export { ACCEPTED_BACKGROUND_TYPES, ACCEPTED_IMAGE_TYPES };

export interface GreetingUpload {
  uploading: boolean;
  backgroundUploading: boolean;
  handleImageUpload: (file: File | null) => Promise<void>;
  handleBackgroundUpload: (file: File | null) => Promise<void>;
}

export function useGreetingUpload({
  guildId,
  image,
  patchImage,
  commit,
  addLayer,
}: {
  guildId: string;
  image: GreetingImage;
  patchImage: (next: GreetingImage) => void;
  commit: () => void;
  addLayer: (layer: GreetingLayer) => void;
}): GreetingUpload {
  const toast = useToast();
  const [uploading, setUploading] = useState(false);
  const [backgroundUploading, setBackgroundUploading] = useState(false);

  const uploadFile = useCallback(
    async (
      file: File | null,
      mode: "layer" | "background",
    ): Promise<string | null> => {
      if (!file) return null;
      if (file.size > MAX_UPLOAD_BYTES) {
        toast.error("파일 크기 초과 (최대 3MB)");
        return null;
      }
      const accepted = mode === "background" ? ACCEPTED_BACKGROUND_TYPES : ACCEPTED_IMAGE_TYPES;
      if (!accepted.split(",").includes(file.type)) {
        toast.error(
          mode === "background"
            ? "PNG, JPEG, WebP, GIF만 지원"
            : "PNG, JPEG, WebP만 지원",
        );
        return null;
      }
      const form = new FormData();
      form.append("file", file);
      const endpoint = mode === "layer" ? "layer-image" : "background";
      const res = await fetch(`/api/servers/${guildId}/greeting/${endpoint}`, {
        method: "POST",
        body: form,
      });
      if (!res.ok) throw await toApiError(res, "이미지 업로드 실패");
      const body = (await res.json()) as { dataUri?: unknown };
      if (
        typeof body.dataUri !== "string" ||
        !body.dataUri.startsWith("data:image/")
      ) {
        throw new Error("이미지 응답 오류");
      }
      return body.dataUri;
    },
    [guildId, toast],
  );

  const handleImageUpload = useCallback(
    async (file: File | null) => {
      await withPending(setUploading, async () => {
        try {
          const dataUri = await uploadFile(file, "layer");
          if (!dataUri) return;
          const img = await loadImage(dataUri);
          let width = 400;
          let height = 400;
          if (img && img.naturalWidth > 0) {
            width = 400;
            height = Math.max(
              1,
              Math.round((400 * img.naturalHeight) / img.naturalWidth),
            );
          }
          addLayer(createImageLayer(dataUri, width, height));
          toast.success("이미지 레이어 추가됨");
        } catch (err) {
          const apiError = toError(err, "이미지 업로드 실패");
          toast.error(
            apiError.message,
            apiError.retryable ? "잠시 후 다시 시도해 주세요." : undefined,
          );
        }
      });
    },
    [addLayer, uploadFile, toast],
  );

  const handleBackgroundUpload = useCallback(
    async (file: File | null) => {
      await withPending(setBackgroundUploading, async () => {
        try {
          const dataUri = await uploadFile(file, "background");
          if (!dataUri) return;
          patchImage({ ...image, background: { presetId: null, dataUri } });
          commit();
          toast.success(
            dataUri.startsWith("data:image/gif;")
              ? "움직이는 배경 적용됨"
              : "배경 이미지 적용됨",
          );
        } catch (err) {
          const apiError = toError(err, "배경 이미지 업로드 실패");
          toast.error(
            apiError.message,
            apiError.retryable ? "잠시 후 다시 시도해 주세요." : undefined,
          );
        }
      });
    },
    [image, patchImage, commit, uploadFile, toast],
  );

  return { uploading, backgroundUploading, handleImageUpload, handleBackgroundUpload };
}
