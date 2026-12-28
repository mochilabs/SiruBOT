import Link from "next/link";

import Container from "@/components/container";
import { PageHeader } from "@/components/layout/page-header";
import { Card } from "@/components/ui/card";
import { articleTitle, type LegalBlock, type LegalDocument } from "@/lib/legal-content";
import { supplement } from "@/lib/legal-markdown";

const LINK_CLASS = "font-semibold text-primary-text underline-offset-4 hover:underline focus-visible:rounded-control focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";
const articleId = (index: number) => `article-${index + 1}`;

/** Command names are written in backticks, as in the Markdown version of the page. */
function Text({ children }: { children: string }) {
	return children.split("`").map((piece, index) =>
		index % 2 === 1 ? (
			<code key={index} className="rounded-control-inner bg-surface-2 px-1.5 py-0.5 font-sans font-semibold">
				{piece}
			</code>
		) : (
			piece
		),
	);
}

function LegalTable({ caption, head, rows }: Extract<LegalBlock, { table: unknown }>["table"]) {
	return (
		<table className="w-full border-collapse text-left text-sm max-sm:block">
			<caption className="pb-2 text-left font-semibold text-foreground max-sm:block">
				<Text>{caption}</Text>
			</caption>
			<thead className="max-sm:sr-only">
				<tr className="border-y border-border bg-surface-2">
					{head.map((cell) => (
						<th key={cell} scope="col" className="px-3 py-2.5 font-semibold whitespace-nowrap">
							{cell}
						</th>
					))}
				</tr>
			</thead>
			<tbody className="max-sm:block max-sm:border-t max-sm:border-border">
				{rows.map((cells) => (
					<tr key={cells[0]} className="border-b border-border align-top max-sm:block max-sm:py-3">
						{cells.map((cell, index) =>
							index === 0 ? (
								<th key={index} scope="row" className="font-semibold max-sm:block max-sm:pb-1.5 sm:min-w-28 sm:px-3 sm:py-2.5">
									{cell}
								</th>
							) : (
								<td key={index} className="text-muted-foreground max-sm:grid max-sm:grid-cols-[5rem_minmax(0,1fr)] max-sm:gap-2 max-sm:py-0.5 sm:px-3 sm:py-2.5">
									<span aria-hidden className="font-medium text-foreground sm:hidden">
										{head[index]}
									</span>
									<span>
										<Text>{cell}</Text>
									</span>
								</td>
							),
						)}
					</tr>
				))}
			</tbody>
		</table>
	);
}

function Block({ block }: { block: LegalBlock }) {
	if (typeof block === "string") {
		return (
			<p>
				<Text>{block}</Text>
			</p>
		);
	}
	if ("table" in block) return <LegalTable {...block.table} />;
	if ("links" in block) {
		return (
			<ul className="flex flex-wrap gap-x-5 gap-y-2">
				{block.links.map(({ label, href }) => (
					<li key={label}>
						<Link href={href} className={LINK_CLASS} {...(href.startsWith("/") ? {} : { target: "_blank", rel: "noopener noreferrer" })}>
							{label}
						</Link>
					</li>
				))}
			</ul>
		);
	}
	const List = "clauses" in block ? "ol" : "ul";
	const items = "clauses" in block ? block.clauses : block.list;
	return (
		<List className={`flex flex-col gap-1.5 pl-5 marker:text-muted-foreground ${List === "ol" ? "list-decimal" : "list-disc"}`}>
			{items.map((item) => (
				<li key={item} className="pl-1">
					<Text>{item}</Text>
				</li>
			))}
		</List>
	);
}

export function LegalDocumentPage({ document }: { document: LegalDocument }) {
	const { title, revised, effective, intro, sections } = document;
	return (
		<Container>
			<div className="mx-auto max-w-4xl">
				<PageHeader title={title} description={`개정일 ${revised}, 시행일 ${effective}`} />
				<Card padding="lg">
					<article className="flex flex-col gap-10 text-[0.9375rem] leading-7 break-keep text-foreground">
						<p>{intro}</p>
						<nav aria-label="목차" className="border-y border-border py-5">
							<p className="pb-2 font-bold">목차</p>
							<ol className="grid gap-x-8 text-sm sm:grid-flow-col sm:grid-cols-2" style={{ gridTemplateRows: `repeat(${Math.ceil(sections.length / 2)}, auto)` }}>
								{sections.map((section, index) => (
									<li key={section.title}>
										<a href={`#${articleId(index)}`} className="flex items-center py-1 text-muted-foreground hover:text-primary-text pointer-coarse:min-h-11">
											{articleTitle(index, section.title)}
										</a>
									</li>
								))}
							</ol>
						</nav>
						{sections.map((section, index) => (
							<section key={section.title} id={articleId(index)} className="flex scroll-mt-28 flex-col gap-4">
								<h2 className="text-lg font-bold">{articleTitle(index, section.title)}</h2>
								{section.blocks.map((block, position) => (
									<Block key={position} block={block} />
								))}
							</section>
						))}
						<section className="flex flex-col gap-2 border-t border-border pt-8">
							<h2 className="text-lg font-bold">부칙</h2>
							<p>{supplement(effective)}</p>
						</section>
					</article>
				</Card>
			</div>
		</Container>
	);
}
