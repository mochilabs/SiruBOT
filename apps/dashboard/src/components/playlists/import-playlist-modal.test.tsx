// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Playlist } from "@/types/playlist";

import { ImportPlaylistModal } from "./import-playlist-modal";

const LINK = "https://www.youtube.com/playlist?list=PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf";
const RESULT = { playlistId: "p9", playlistName: "출근길", created: true, added: 12, duplicates: 0, missing: 3, overLimit: 0 };
const playlists: Playlist[] = [{ id: "p1", name: "내 목록", description: null, isPublic: false, createdAt: "2026-01-01T00:00:00.000Z" }];

const fetchMock = vi.fn();
const onClose = vi.fn();
const onSettled = vi.fn();
let root: Root;
let host: HTMLDivElement;

const text = () => document.body.textContent ?? "";
const button = (label: string) => [...document.querySelectorAll("button")].find((el) => el.textContent?.trim() === label);
const input = () => document.querySelector<HTMLInputElement>('input[inputmode="url"]')!;

async function render(open = true) {
	await act(async () => {
		root.render(<ImportPlaylistModal open={open} playlists={playlists} onClose={onClose} onSettled={onSettled} />);
	});
}
async function type(value: string) {
	await act(async () => {
		Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input(), value);
		input().dispatchEvent(new Event("input", { bubbles: true }));
	});
}
async function submit() {
	await act(async () => {
		document.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
	});
}

beforeEach(async () => {
	vi.clearAllMocks();
	vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
	vi.stubGlobal("fetch", fetchMock);
	host = document.createElement("div");
	document.body.append(host);
	root = createRoot(host);
	await render();
});
afterEach(async () => {
	await act(async () => { root.unmount(); });
	host.remove();
	vi.unstubAllGlobals();
});

describe("ImportPlaylistModal", () => {
	it("주소가 비면 보낼 수 없고, 잘못된 주소는 요청 없이 이유를 알려줘요", async () => {
		expect(button("가져오기")?.disabled).toBe(true);
		await type("https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=RDdQw4w9WgXcQ");
		await submit();
		expect(document.querySelector('[role="alert"]')?.textContent).toContain("믹스");
		expect(input().getAttribute("aria-invalid")).toBe("true");
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it("가져오는 동안 진행 상황을 보이고 두 번 보내지 않으며, 끝나면 결과를 보여줘요", async () => {
		let finish!: (res: Response) => void;
		fetchMock.mockImplementation(() => new Promise((resolve) => (finish = resolve)));
		await type(LINK);
		await submit();
		await submit();
		expect(fetchMock).toHaveBeenCalledOnce();
		expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toEqual({ link: LINK });
		expect(text()).toContain("곡을 불러오고 있어요");
		expect(button("취소")?.disabled).toBe(true);

		await act(async () => { finish(Response.json({ result: RESULT })); });
		expect(text()).toContain("출근길 플레이리스트에 12곡을 담았어요.");
		expect(text()).toContain("불러오지 못한 곡: 3곡");
		expect(onSettled).toHaveBeenCalledExactlyOnceWith(RESULT);
		await act(async () => { button("확인")!.click(); });
		expect(onClose).toHaveBeenCalledOnce();
	});

	it("실패하면 서버가 준 이유를 보이고 주소를 남겨 다시 시도할 수 있어요", async () => {
		fetchMock.mockResolvedValue(Response.json({ error: "가져올 곡을 찾지 못했어요." }, { status: 400 }));
		await type(LINK);
		await submit();
		expect(document.querySelector('[role="alert"]')?.textContent).toBe("가져올 곡을 찾지 못했어요.");
		expect(input().value).toBe(LINK);
		expect(button("가져오기")?.disabled).toBe(false);
		expect(onSettled).toHaveBeenCalledExactlyOnceWith(null);
	});

	it("담을 곳은 새 플레이리스트가 기본이고 다시 열면 비어 있어요", async () => {
		expect(document.querySelector('[data-slot="select-trigger"]')?.textContent).toContain("새 플레이리스트");
		await type(LINK);
		await render(false);
		await render(true);
		expect(input().value).toBe("");
	});
});
