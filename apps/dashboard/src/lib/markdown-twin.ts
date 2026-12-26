import type { Metadata } from "next";

// Public pages also answer at `<path>.md` (`/index.md` for the home) so answer engines can read them without the UI.
export function markdownTwinPath(path: string): string {
	return path === "/" ? "/index.md" : `${path}.md`;
}

// A segment's `alternates` replaces the layout's, so the canonical is repeated here.
export function markdownAlternates(path: string): NonNullable<Metadata["alternates"]> {
	return { canonical: "./", types: { "text/markdown": markdownTwinPath(path) } };
}

const MARKDOWN_TYPE = "text/markdown; charset=utf-8";

export function markdownResponse(lines: readonly string[]): Response {
	return new Response(`${lines.join("\n").trim()}\n`, {
		headers: { "Content-Type": MARKDOWN_TYPE, "Cache-Control": "public, max-age=3600" },
	});
}

// Upstream data is down; answer engines should retry rather than cache an empty twin.
export function markdownUnavailable(message: string): Response {
	return new Response(`${message}\n`, { status: 503, headers: { "Content-Type": MARKDOWN_TYPE, "Retry-After": "60" } });
}
