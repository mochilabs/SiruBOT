"use client";

import { toast } from "@/components/ui/toast";
import { toError } from "@/lib/api-error";

const SAVED_APPLY_HINT = "봇이 곧 새 설정을 적용해요.";

export function notifyApiError(error: unknown, fallback: string): void {
	const apiError = toError(error, fallback);
	toast.error(apiError.message, apiError.retryable ? "잠시 후 다시 시도해 주세요." : undefined);
}

export function notifySaved(message: string, description: string | null = SAVED_APPLY_HINT): void {
	toast.success(message, description ?? undefined);
}

const UNDO_TOAST_TIMEOUT_MS = 5000;
const undoToastIds = new Map<string, string>();

export function notifyUndoable(key: string, message: string, onUndo: () => void): void {
	const previous = undoToastIds.get(key);
	if (previous) toast.close(previous);
	const id = toast.add({
		type: "success",
		title: message,
		timeout: UNDO_TOAST_TIMEOUT_MS,
		actionProps: {
			children: "되돌리기",
			onClick: () => {
				toast.close(id);
				if (undoToastIds.get(key) === id) undoToastIds.delete(key);
				onUndo();
			},
		},
	});
	undoToastIds.set(key, id);
}
