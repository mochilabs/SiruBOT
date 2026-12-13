"use client";

import { Fragment, useId, useLayoutEffect, useRef } from "react";
import Link from "next/link";
import { ChevronDown, ChevronRight } from "lucide-react";

import {
  SidebarIndicatorOverlay,
  useSidebarIndicator,
} from "@/components/primitives/sidebar-indicator";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { useNavGroupsStore } from "@/store/use-nav-groups-store";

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

interface NavSection {
  group: string | undefined;
  title: string | undefined;
  entries: { item: ServerFeatureItem; index: number }[];
}

function toSections(
  items: readonly ServerFeatureItem[],
  groupLabels: Readonly<Record<string, string>> | undefined,
): NavSection[] {
  const sections: NavSection[] = [];
  items.forEach((item, index) => {
    const last = sections.at(-1);
    if (last && last.group === item.group) {
      last.entries.push({ item, index });
      return;
    }
    sections.push({
      group: item.group,
      title: item.group ? groupLabels?.[item.group] : undefined,
      entries: [{ item, index }],
    });
  });
  return sections;
}

// Opened groups stay open across pages and reloads; arriving on a page also opens its group.
function useOpenGroups(activeGroup: string | undefined) {
  const openGroups = useNavGroupsStore((state) => state.openGroups);
  const openGroup = useNavGroupsStore((state) => state.openGroup);
  const toggle = useNavGroupsStore((state) => state.toggleGroup);
  useLayoutEffect(() => {
    if (activeGroup) openGroup(activeGroup);
  }, [activeGroup, openGroup]);
  return { openGroups, toggle };
}

function ServerNavGroupToggle({
  title,
  count,
  open,
  first,
  controls,
  onToggle,
}: {
  title: string;
  count: number;
  open: boolean;
  first: boolean;
  controls: string;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      data-nav-group-toggle
      aria-expanded={open}
      aria-controls={controls}
      onClick={onToggle}
      className={cn(
        "flex w-full items-center gap-2 rounded-menu border-0 px-3.5 py-1.5 text-left text-2xs font-bold tracking-wide text-muted-foreground transition-colors duration-fast state-layer hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11",
        !first && "mt-1",
      )}
    >
      <span className="min-w-0 flex-1 truncate">{title}</span>
      {!open && <span className="shrink-0 font-medium tabular-nums">{count}</span>}
      <ChevronDown
        size={14}
        aria-hidden
        className={cn("shrink-0 transition-transform duration-fast", !open && "-rotate-90")}
      />
    </button>
  );
}

export function ServerFeatureNavList({
  items,
  active,
  onSelect,
  groupLabels,
}: Omit<ServerFeatureSidebarProps, "header" | "label">) {
  const listId = useId();
  const itemRefs = useRef<(HTMLElement | null)[]>([]);
  const activeIndex = items.findIndex((item) => item.key === active);
  const activeGroup = items[activeIndex]?.group;
  const { openGroups, toggle } = useOpenGroups(activeGroup);
  const sections = toSections(items, groupLabels);
  const isHidden = (group: string | undefined) =>
    Boolean(group && groupLabels?.[group]) && !openGroups.includes(group as string);
  const visibleActiveIndex = isHidden(activeGroup) ? -1 : activeIndex;
  const getItemEl = (index: number) => itemRefs.current[index];
  const indicator = useSidebarIndicator(items, visibleActiveIndex, getItemEl);

  return (
    <div className="relative flex flex-col gap-0.5">
      <SidebarIndicatorOverlay indicator={indicator} />
      {sections.map((section, sectionIdx) => {
        const collapsible = Boolean(section.group && section.title);
        const open = !collapsible || openGroups.includes(section.group as string);
        const panelId = `${listId}-${section.group ?? sectionIdx}`;
        return (
          <Fragment key={section.group ?? `section-${sectionIdx}`}>
            {collapsible ? (
              <ServerNavGroupToggle
                title={section.title as string}
                count={section.entries.length}
                open={open}
                first={sectionIdx === 0}
                controls={panelId}
                onToggle={() => toggle(section.group as string)}
              />
            ) : (
              sectionIdx !== 0 && (
                <div role="separator" className="mx-3 my-1 h-px bg-border" />
              )
            )}
            {open && (
              <div id={panelId} className="flex flex-col gap-0.5">
                {section.entries.map(({ item, index }) => (
                  <ServerNavItem
                    key={item.key}
                    item={item}
                    active={item.key === active}
                    onSelect={onSelect}
                    itemRef={(el) => {
                      itemRefs.current[index] = el;
                    }}
                  />
                ))}
              </div>
            )}
          </Fragment>
        );
      })}
    </div>
  );
}

function ServerNavItem({
  item,
  active: isActive,
  onSelect,
  itemRef,
}: {
  item: ServerFeatureItem;
  active: boolean;
  onSelect: (key: string) => void;
  itemRef: (el: HTMLElement | null) => void;
}) {
  if (item.href) {
    return (
      <Link
        href={item.href}
        ref={itemRef}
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
    );
  }
  return (
    <button
      type="button"
      ref={itemRef}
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
          isActive ? "text-primary-text" : "text-muted-foreground",
        )}
      >
        {item.icon}
      </span>
      <span className="min-w-0 flex-1 truncate">{item.label}</span>
      {item.dimmed && (
        <span className="shrink-0 text-2xs font-semibold text-muted-foreground">
          꺼짐
        </span>
      )}
    </button>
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
