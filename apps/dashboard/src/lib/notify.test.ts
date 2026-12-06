import { beforeEach, describe, expect, it, vi } from "vitest";

const toastMock = vi.hoisted(() => ({
	success: vi.fn(),
	error: vi.fn(),
	add: vi.fn(),
	close: vi.fn(),
}));

vi.mock("@/components/ui/toast", () => ({ toast: toastMock }));

import { ApiError } from "@/lib/api-error";
import { notifyApiError, notifySaved, notifyUndoable } from "@/lib/notify";

beforeEach(() => {
	toastMock.success.mockClear();
	toastMock.error.mockClear();
	toastMock.close.mockClear();
	let next = 0;
	toastMock.add.mockReset();
	toastMock.add.mockImplementation(() => `toast-${++next}`);
});

describe("notifyApiError", () => {
	it("ApiError면 서버 메시지를 그대로 보여주고 재시도 가능일 때만 재시도 안내를 덧붙여요", () => {
		notifyApiError(new ApiError("저장에 실패했어요.", true, 500), "폴백 메시지");
		expect(toastMock.error).toHaveBeenCalledWith("저장에 실패했어요.", "잠시 후 다시 시도해 주세요.");
	});

	it("401/403(retryable=false)은 재시도 안내를 붙이지 않아요", () => {
		notifyApiError(new ApiError("세션이 만료됐어요.", false, 401), "폴백 메시지");
		expect(toastMock.error).toHaveBeenCalledWith("세션이 만료됐어요.", undefined);
	});

	it("ApiError가 아니면 fallback 메시지를 써요", () => {
		notifyApiError(new Error("network down"), "저장에 실패했어요.");
		expect(toastMock.error).toHaveBeenCalledWith("저장에 실패했어요.", "잠시 후 다시 시도해 주세요.");
	});
});

describe("notifySaved", () => {
	it("부제를 안 주면 공용 적용 안내를 써요", () => {
		notifySaved("설정을 저장했어요.");
		expect(toastMock.success).toHaveBeenCalledWith("설정을 저장했어요.", "봇이 곧 새 설정을 적용해요.");
	});

	it("부제가 null이면 부제 없이 보내요", () => {
		notifySaved("설정을 저장했어요.", null);
		expect(toastMock.success).toHaveBeenCalledWith("설정을 저장했어요.", undefined);
	});
});

describe("notifyUndoable", () => {
	it("되돌리기 액션이 달린 성공 토스트를 띄워요", () => {
		const onUndo = vi.fn();
		notifyUndoable("feature:a", "켰어요.", onUndo);
		const options = toastMock.add.mock.calls[0]![0];
		expect(options).toMatchObject({ type: "success", title: "켰어요.", actionProps: { children: "되돌리기" } });
		options.actionProps.onClick();
		expect(onUndo).toHaveBeenCalledOnce();
		expect(toastMock.close).toHaveBeenCalledWith("toast-1");
	});

	it("같은 키의 이전 토스트는 닫고 다른 키는 건드리지 않아요", () => {
		notifyUndoable("feature:b", "하나", vi.fn());
		notifyUndoable("feature:c", "다른 기능", vi.fn());
		expect(toastMock.close).not.toHaveBeenCalled();
		notifyUndoable("feature:b", "둘", vi.fn());
		expect(toastMock.close).toHaveBeenCalledTimes(1);
		expect(toastMock.close).toHaveBeenCalledWith("toast-1");
	});

	it("되돌린 뒤 같은 키로 다시 띄워도 닫힌 토스트를 또 닫지 않아요", () => {
		notifyUndoable("feature:d", "하나", vi.fn());
		toastMock.add.mock.calls[0]![0].actionProps.onClick();
		toastMock.close.mockClear();
		notifyUndoable("feature:d", "둘", vi.fn());
		expect(toastMock.close).not.toHaveBeenCalled();
	});
});
