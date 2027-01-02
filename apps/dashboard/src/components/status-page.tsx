import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

interface StatusPageProps {
  code: string;
  title: string;
  lead: string;
  actions: ReactNode;
  detail?: ReactNode;
  links: ReactNode;
}

// 404·500 화면이에요. 왼쪽은 무슨 일인지(숫자·제목·설명), 오른쪽은 어디로 갈지(버튼·목록)예요. lg 아래에서는 한 단으로 쌓여요.
export function StatusPage({
  code,
  title,
  lead,
  actions,
  detail,
  links,
}: StatusPageProps) {
  return (
    <main data-slot="status-page" className="mx-auto grid min-h-[calc(100svh-var(--navbar-h))] w-full max-w-md content-center items-center gap-8 px-4 pb-[calc(var(--bottom-chrome)+2.5rem)] pt-10 sm:px-0 lg:py-12 lg:max-w-5xl lg:grid-cols-2 lg:gap-20 lg:px-8">
      <div className="flex min-w-0 flex-col gap-6">
        <p
          aria-hidden
          className="font-title select-none text-[clamp(5rem,24vw,6.5rem)] leading-[0.8] tracking-[-0.03em] text-foreground lg:text-[8rem]"
        >
          {code}
        </p>

        <div className="space-y-3">
          <h1 className="break-keep text-3xl font-bold tracking-[-0.02em] text-foreground sm:text-4xl">
            <span className="sr-only">{code} </span>
            {title}
          </h1>
          <p className="break-keep text-base font-medium leading-relaxed text-muted-foreground sm:text-lg">
            {lead}
          </p>
        </div>
        {detail}
      </div>

      <div className="flex min-w-0 flex-col gap-6">
        <ul className="flex flex-col gap-1">{links}</ul>

        <div className="grid grid-cols-2 gap-3 border-t border-border-subtle pt-6">
          {actions}
        </div>
      </div>
    </main>
  );
}

// Same pair as the home hero: one pink action and one quiet secondary, equal width.
export const statusButtonClass =
  "h-12 w-full justify-center gap-2 px-3 text-sm font-bold pointer-coarse:min-h-11 sm:text-base";

export const statusRowClass = cn(
  "group -mx-2 flex w-[calc(100%+1rem)] items-start gap-3 rounded-row px-2 py-2 text-left transition-colors duration-fast state-layer",
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11",
);

export function StatusRowBody({
  icon,
  title,
  detail,
}: {
  icon: ReactNode;
  title: string;
  detail: string;
}) {
  return (
    <>
      <span
        aria-hidden
        className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-control bg-surface-2 text-muted-foreground transition-colors duration-fast group-hover:text-foreground"
      >
        {icon}
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-foreground">
          {title}
        </span>
        <span className="block break-keep text-xs text-muted-foreground">
          {detail}
        </span>
      </span>
    </>
  );
}
