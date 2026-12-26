import { useCallback, useEffect, useRef, useState } from "react";
import {
  GREETING_IMAGES_MAX_LENGTH,
  GREETING_IMAGES_TOO_LARGE,
  GreetingImage,
  greetingImagesLength,
  GreetingLayer,
} from "@sirubot/utils/memberGreeting";

import { useToast } from "@/components/ui/toast";
import { toApiError, toError } from "@/lib/api-error";
import { fetchWithSessionRetry } from "@/lib/swr";
import { withPending } from "@/lib/with-pending";

import { createImageLayer, loadImage } from "./greeting-draw";

function assertImagesFit(image: GreetingImage, addedLength: number): void {
  if (greetingImagesLength(image) + addedLength > GREETING_IMAGES_MAX_LENGTH) throw new Error(GREETING_IMAGES_TOO_LARGE);
}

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
  getImage,
  patchImage,
  commit,
  addLayer,
}: {
  guildId: string;
  /** The image as it is now: edits made while a file uploads must survive the result. */
  getImage: () => GreetingImage;
  patchImage: (next: GreetingImage) => void;
  commit: () => void;
  addLayer: (layer: GreetingLayer) => void;
}): GreetingUpload {
  const toast = useToast();
  const [uploading, setUploading] = useState(false);
  const [backgroundUploading, setBackgroundUploading] = useState(false);

  const mountedRef = useRef(new AbortController());
  useEffect(() => {
    const controller = new AbortController();
    mountedRef.current = controller;
    return () => controller.abort();
  }, []);

  const uploadFile = useCallback(
    async (
      file: File | null,
      mode: "layer" | "background",
      signal: AbortSignal,
    ): Promise<string | null> => {
      if (!file) return null;
      if (file.size > MAX_UPLOAD_BYTES) {
        toast.error("이미지가 너무 커요. 최대 3MB까지 올릴 수 있어요.");
        return null;
      }
      const accepted = mode === "background" ? ACCEPTED_BACKGROUND_TYPES : ACCEPTED_IMAGE_TYPES;
      if (!accepted.split(",").includes(file.type)) {
        toast.error(
          mode === "background"
            ? "PNG, JPEG, WebP, GIF 이미지만 지원해요."
            : "PNG, JPEG, WebP 이미지만 지원해요.",
        );
        return null;
      }
      const form = new FormData();
      form.append("file", file);
      const endpoint = mode === "layer" ? "layer-image" : "background";
      const res = await fetchWithSessionRetry(`/api/servers/${guildId}/greeting/${endpoint}`, {
        method: "POST",
        body: form,
        signal,
      });
      if (!res.ok) throw await toApiError(res, "이미지를 올리지 못했어요.");
      const body = (await res.json()) as { dataUri?: unknown };
      if (
        typeof body.dataUri !== "string" ||
        !body.dataUri.startsWith("data:image/")
      ) {
        throw new Error("이미지 응답이 올바르지 않아요.");
      }
      return body.dataUri;
    },
    [guildId, toast],
  );

  const handleImageUpload = useCallback(
    async (file: File | null) => {
      const { signal } = mountedRef.current;
      await withPending(setUploading, async () => {
        try {
          const dataUri = await uploadFile(file, "layer", signal);
          if (!dataUri) return;
          const img = await loadImage(dataUri);
          if (signal.aborted) return;
          assertImagesFit(getImage(), dataUri.length);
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
          toast.success("이미지 레이어를 추가했어요.");
        } catch (err) {
          if (signal.aborted) return;
          const apiError = toError(err, "이미지를 올리지 못했어요.");
          toast.error(
            apiError.message,
            apiError.retryable ? "잠시 후 다시 시도해 주세요." : undefined,
          );
        }
      });
    },
    [getImage, addLayer, uploadFile, toast],
  );

  const handleBackgroundUpload = useCallback(
    async (file: File | null) => {
      const { signal } = mountedRef.current;
      await withPending(setBackgroundUploading, async () => {
        try {
          const dataUri = await uploadFile(file, "background", signal);
          if (!dataUri || signal.aborted) return;
          const next = { ...getImage(), background: { presetId: null, dataUri } };
          assertImagesFit(next, 0);
          patchImage(next);
          commit();
          toast.success(
            dataUri.startsWith("data:image/gif;")
              ? "움직이는 배경을 넣었어요."
              : "배경 이미지를 넣었어요.",
          );
        } catch (err) {
          if (signal.aborted) return;
          const apiError = toError(err, "배경 이미지를 준비하지 못했어요.");
          toast.error(
            apiError.message,
            apiError.retryable ? "잠시 후 다시 시도해 주세요." : undefined,
          );
        }
      });
    },
    [getImage, patchImage, commit, uploadFile, toast],
  );

  return { uploading, backgroundUploading, handleImageUpload, handleBackgroundUpload };
}
