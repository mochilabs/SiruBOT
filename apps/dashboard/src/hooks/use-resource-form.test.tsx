// @vitest-environment happy-dom
import { act, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { diffFormFields, useResourceForm } from "./use-resource-form";

interface Source {
	enabled: boolean;
	channelId: string | null;
	roles: string[];
}

interface Draft {
	enabled: boolean;
	channelId: string | null;
	roles: string[];
}

const saved: Source = { enabled: false, channelId: null, roles: ["a", "b"] };
const toDraft = (source: Source): Draft => ({ enabled: source.enabled, channelId: source.channelId, roles: source.roles });

let current: ReturnType<typeof useResourceForm<Draft, Source>>;
let data: Source | undefined;
let save: (form: Draft) => Promise<Source>;
let root: Root;
let element: HTMLDivElement;

function Probe() {
	const state = useResourceForm<Draft, Source>({ data, map: toDraft, save: (form) => save(form) });
	useEffect(() => {
		current = state;
	});
	return null;
}

const render = () => act(async () => root.render(<Probe />));

beforeEach(async () => {
	vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
	data = saved;
	save = vi.fn(async (form: Draft) => ({ ...form }));
	element = document.createElement("div");
	document.body.append(element);
	root = createRoot(element);
	await render();
});

afterEach(async () => {
	await act(async () => root.unmount());
	element.remove();
	vi.unstubAllGlobals();
});

describe("useResourceForm", () => {
	it("starts from the mapped baseline with no dirt, and stays null until data arrives", async () => {
		expect(current.form).toEqual(toDraft(saved));
		expect(current.dirty).toBe(false);
		await act(async () => root.unmount());
		data = undefined;
		root = createRoot(element);
		await render();
		expect(current.form).toBeNull();
	});

	it("tracks dirty by comparing to the baseline, including ordered lists", async () => {
		await act(async () => current.patch({ channelId: "c1" }));
		expect(current.dirty).toBe(true);
		await act(async () => current.patch({ channelId: null }));
		expect(current.dirty).toBe(false);
		await act(async () => current.patch({ roles: ["b", "a"] }));
		expect(current.dirty).toBe(true);
	});

	it("keeps a failed draft, then saves and rebases on retry", async () => {
		save = vi.fn().mockRejectedValueOnce(new Error("실패")).mockImplementationOnce(async (form: Draft) => ({ ...form }));
		await act(async () => current.patch({ channelId: "c1" }));
		await act(async () => {
			await expect(current.submit()).rejects.toThrow("실패");
		});
		expect(current.form?.channelId).toBe("c1");
		expect(current.dirty).toBe(true);
		expect(current.saving).toBe(false);
		await act(async () => {
			await current.submit();
		});
		expect(current.dirty).toBe(false);
		expect(save).toHaveBeenCalledTimes(2);
	});

	it("commitExternal rebases only the given fields and keeps other drafts", async () => {
		await act(async () => current.patch({ channelId: "c1" }));
		await act(async () => current.commitExternal({ enabled: true }));
		expect(current.form).toEqual({ enabled: true, channelId: "c1", roles: ["a", "b"] });
		expect(current.dirty).toBe(true);
		await act(async () => current.patch({ channelId: null }));
		expect(current.dirty).toBe(false);
	});

	it("does not mark the committed field dirty on its own", async () => {
		await act(async () => current.commitExternal({ enabled: true }));
		expect(current.form?.enabled).toBe(true);
		expect(current.dirty).toBe(false);
	});

	it("restoreExternal restores draft and baseline independently", async () => {
		await act(async () => current.patch({ channelId: "c1" }));
		expect(current.dirty).toBe(true);
		await act(async () => current.commitExternal({ channelId: null }));
		expect(current.form?.channelId).toBeNull();
		expect(current.baseline?.channelId).toBeNull();
		expect(current.dirty).toBe(false);
		await act(async () => current.restoreExternal({ channelId: "c1" }, { channelId: null }));
		expect(current.form?.channelId).toBe("c1");
		expect(current.baseline?.channelId).toBeNull();
		expect(current.dirty).toBe(true);
		await act(async () => current.patch({ channelId: null }));
		expect(current.dirty).toBe(false);
	});

	it("reset drops the draft back to the baseline", async () => {
		await act(async () => current.patch({ channelId: "c1", roles: [] }));
		await act(async () => current.reset());
		expect(current.form).toEqual(toDraft(saved));
		expect(current.dirty).toBe(false);
	});

	it("does not overwrite a dirty draft when the source changes", async () => {
		await act(async () => current.patch({ channelId: "c1" }));
		data = { ...saved, enabled: true };
		await render();
		expect(current.form?.enabled).toBe(false);
		expect(current.form?.channelId).toBe("c1");
	});

	it("diffFormFields returns only changed keys including ordered arrays", () => {
		expect(diffFormFields({ enabled: true, channelId: null, roles: ["a", "b"] }, saved)).toEqual({ enabled: true });
		expect(diffFormFields({ enabled: false, channelId: null, roles: ["b", "a"] }, saved)).toEqual({ roles: ["b", "a"] });
		expect(diffFormFields(saved, saved)).toEqual({});
	});

	it("diffFormFields compares nested objects and arrays of objects recursively", () => {
		const base = { config: { retries: 3, tags: [{ id: 1, label: "a" }] } };
		expect(diffFormFields({ config: { retries: 3, tags: [{ id: 1, label: "a" }] } }, base)).toEqual({});
		expect(diffFormFields({ config: { retries: 3, tags: [{ id: 1, label: "b" }] } }, base)).toEqual({
			config: { retries: 3, tags: [{ id: 1, label: "b" }] },
		});
		expect(diffFormFields({ config: { retries: 4, tags: [{ id: 1, label: "a" }] } }, base)).toEqual({
			config: { retries: 4, tags: [{ id: 1, label: "a" }] },
		});
	});
});
