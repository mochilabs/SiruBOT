"use client";

import { Fragment, useRef } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";

import { SectionLabel } from "@/components/primitives/section-label";
import {
  SidebarIndicatorOverlay,
  useSidebarIndicator,
} from "@/components/primitives/sidebar-indicator";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export interface ServerFeatureItem {
  key: string;
  label: string;
  icon?: React.ReactNode;
  group?: string;
  dimmed?: boolean;
  href?: string;
}

interface ServerFeatureSidebarProps {
  items: readonly ServerFeatureItem[];
  active: string;
  onSelect: (key: string) => void;
  groupLabels?: Readonly<Record<string, string>>;
  header?: React.ReactNode;
  label?: string;
}

export const SERVER_NAV_LABEL = "서버 설정 기능";

export function ServerNavGroupLabel({
  first,
  children,
}: {
  first: boolean;
  children: React.ReactNode;
}) {
  return (
    <SectionLabel
      as="p"
      className={cn(
        "px-3.5 pb-1 text-2xs font-bold tracking-wide",
        first ? "pt-1" : "pt-3",
      )}
    >
      {children}
    </SectionLabel>
  );
}

export function ServerFeatureNavList({
  items,
  active,
  onSelect,
  groupLabels,
}: Omit<ServerFeatureSidebarProps, "header" | "label">) {
  const itemRefs = useRef<(HTMLElement | null)[]>([]);
  const activeIndex = items.findIndex((item) => item.key === active);
  const getItemEl = (index: number) => itemRefs.current[index];
  const indicator = useSidebarIndicator(items, activeIndex, getItemEl);

  return (
    <div className="relative flex flex-col gap-0.5">
      <SidebarIndicatorOverlay indicator={indicator} />
      {items.map((item, idx) => {
        const startsGroup = item.group !== items[idx - 1]?.group;
        const groupTitle =
          startsGroup && item.group ? groupLabels?.[item.group] : undefined;
        const isActive = item.key === active;
        return (
          <Fragment key={item.key}>
            {groupTitle ? (
              <ServerNavGroupLabel first={idx === 0}>
                {groupTitle}
              </ServerNavGroupLabel>
            ) : (
              startsGroup &&
              idx !== 0 && (
                <div
                  role="separator"
                  className="mx-3 my-1 h-px bg-border"
                />
              )
            )}
            {item.href ? (
              <Link
                href={item.href}
                ref={(el) => {
                  itemRefs.current[idx] = el;
                }}
                className={cn(
                  "relative z-10 flex w-full items-center gap-3 rounded-menu px-3.5 py-2 text-left pointer-coarse:min-h-11 text-sm font-medium text-foreground/70 transition-colors duration-fast state-layer hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring",
                  item.dimmed && "opacity-55 hover:opacity-80",
                )}
              >
                <span aria-hidden className="shrink-0 text-muted-foreground">
                  {item.icon}
                </span>
                <span className="min-w-0 flex-1 truncate">{item.label}</span>
                {item.dimmed && (
                  <span className="shrink-0 text-2xs font-semibold text-muted-foreground">
                    꺼짐
                  </span>
                )}
                <ChevronRight size={14} aria-hidden className="shrink-0 text-muted-foreground" />
              </Link>
            ) : (
              <button
                type="button"
                ref={(el) => {
                  itemRefs.current[idx] = el;
                }}
                onClick={() => onSelect(item.key)}
                aria-current={isActive ? "true" : undefined}
                className={cn(
                  "relative z-10 flex w-full items-center gap-3 rounded-menu border-0 px-3.5 py-2 text-left pointer-coarse:min-h-11 text-sm transition-colors duration-fast focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring",
                  isActive
                    ? "font-bold text-primary-text"
                    : "font-medium text-foreground/70 state-layer hover:text-foreground",
                  item.dimmed && !isActive && "opacity-55 hover:opacity-80",
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    "shrink-0 transition-colors duration-fast",
                    isActive
                      ? "text-primary-text"
                      : "text-muted-foreground",
                  )}
                >
                  {item.icon}
                </span>
                <span className="min-w-0 flex-1 truncate">
                  {item.label}
                </span>
                {item.dimmed && (
                  <span className="shrink-0 text-2xs font-semibold text-muted-foreground">
                    꺼짐
                  </span>
                )}
              </button>
            )}
          </Fragment>
        );
      })}
    </div>
  );
}

export function ServerFeatureSidebar({ header, label = SERVER_NAV_LABEL, ...listProps }: ServerFeatureSidebarProps) {
  return (
    // The card fits the pane and only the item list scrolls, so the scrollbar stays inside the rounded card.
    <nav className="flex w-full flex-col expanded:max-h-(--pane-max-h)" aria-label={label}>
      <Card padding="none" className="flex min-h-0 flex-col overflow-hidden">
        {header && (
          <div className="shrink-0 border-b border-border-subtle p-2">
            {header}
          </div>
        )}
        <div className="mr-1 mb-2 min-h-0 overflow-y-auto overscroll-contain p-2 pr-1">
          <ServerFeatureNavList {...listProps} />
        </div>
      </Card>
    </nav>
  );
}
