"use client";

import { useId, useState } from "react";
import { ChevronDown } from "lucide-react";

import { ArrowCtaIcon } from "@/components/home/cta-icons";
import { FAQ_ITEMS } from "@/components/home/faq-items";
import { HELP_LINK } from "@/components/home/help-link";
import { Collapse } from "@/components/motion/primitives";
import { cn } from "@/lib/utils";


export function FaqSection() {
	const baseId = useId();
	const [openIndex, setOpenIndex] = useState<number | null>(null);

	return (
		<section className="home-band-alt border-t border-border-subtle py-20 sm:py-28">
			<div className="mx-auto grid w-full max-w-7xl grid-cols-1 gap-10 px-(--page-margin) lg:grid-cols-12 lg:gap-12">
				<div className="lg:col-span-4">
					<h2 className="font-title break-keep text-3xl font-bold leading-[1.15] tracking-[-0.02em] text-foreground sm:text-5xl lg:text-[3.5rem]">자주 묻는 질문</h2>
					<p className="mt-3 max-w-xs break-keep text-sm font-medium leading-relaxed text-muted-foreground sm:text-base lg:text-lg">
						처음 쓰다가 자주 막히는 부분을 모았어요.
					</p>
					<a
						href={HELP_LINK.href}
						target="_blank"
						rel="noopener noreferrer"
						className="group/cta mt-5 inline-flex min-h-11 items-center gap-1.5 rounded-control text-sm font-semibold text-primary-text lg:text-base underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-0"
					>
						{HELP_LINK.label}
						<ArrowCtaIcon />
					</a>
				</div>

				<div className="divide-y divide-border-subtle border-y border-border-subtle lg:col-span-8">
					{FAQ_ITEMS.map((item, index) => {
						const isOpen = openIndex === index;
						const btnId = `${baseId}-btn-${index}`;
						const panelId = `${baseId}-panel-${index}`;

						return (
							<div key={item.question}>
								<h3 className="m-0">
									<button
										type="button"
										id={btnId}
										aria-expanded={isOpen}
										aria-controls={panelId}
										onClick={() => setOpenIndex((prev) => (prev === index ? null : index))}
										className="flex w-full min-h-14 cursor-pointer items-center justify-between gap-4 rounded-control-inner py-5 text-left text-base font-semibold lg:text-xl text-foreground transition-colors duration-fast hover:text-primary-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
									>
										<span className="break-keep">{item.question}</span>
										<ChevronDown
											size={18}
											aria-hidden
											className={cn(
												"shrink-0 text-muted-foreground transition-transform duration-spatial-fast ease-spatial-fast",
												isOpen && "rotate-180 text-primary-text",
											)}
										/>
									</button>
								</h3>
								<Collapse open={isOpen} id={panelId} role="region" aria-labelledby={btnId}>
									<p className="pb-5 pr-8 break-keep text-sm font-medium leading-relaxed text-muted-foreground lg:text-lg">
												{item.answer}
											</p>
								</Collapse>
							</div>
						);
					})}
				</div>
			</div>
		</section>
	);
}
