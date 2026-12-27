import { Fragment, type ReactNode } from "react";

import { cn } from "@/lib/utils";

function inline(text: string): ReactNode {
	return text.split(/(\*\*[^*]+\*\*|[@#][^\s@#]+)/g).map((piece, index) => {
		if (piece.startsWith("**") && piece.length > 4) return <strong key={index}>{piece.slice(2, -2)}</strong>;
		if (/^[@#]\S/.test(piece)) {
			return (
				<span key={index} className="rounded-[3px] bg-discord-primary/30 px-0.5 font-medium">
					{piece}
				</span>
			);
		}
		return <Fragment key={index}>{piece}</Fragment>;
	});
}

/** The Markdown the bot's messages use most: headings, small text, bold and mentions. */
export function DiscordText({ children }: { children: string }) {
	return (
		<div className="min-w-0 text-sm leading-relaxed break-words text-discord-text">
			{children.split("\n").map((line, index) => {
				const heading = /^(#{1,3}) (.+)$/.exec(line);
				if (heading) {
					return (
						<p key={index} className={cn("font-bold", heading[1]!.length === 3 ? "text-base" : "text-lg")}>
							{inline(heading[2]!)}
						</p>
					);
				}
				if (line.startsWith("-# ")) {
					return (
						<p key={index} className="text-xs text-discord-text-muted">
							{inline(line.slice(3))}
						</p>
					);
				}
				return <p key={index} className="min-h-[1.6em]">{inline(line)}</p>;
			})}
		</div>
	);
}
