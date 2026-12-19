"use client";

import { m, useReducedMotion } from "framer-motion";

import { M3_SPRING } from "@/components/motion/tokens";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";

import {
  SERVER_NAV_LABEL,
  type ServerFeatureItem,
  ServerFeatureNavList,
} from "./server-feature-sidebar";

interface ServerMobileNavProps {
  items: readonly ServerFeatureItem[];
  active: string;
  onSelect: (key: string) => void;
  groupLabels?: Readonly<Record<string, string>>;
  header?: React.ReactNode;
  label?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function ServerMobileNav({
  items,
  active,
  onSelect,
  groupLabels,
  header,
  label = SERVER_NAV_LABEL,
  open,
  onOpenChange,
}: ServerMobileNavProps) {
  const reduce = useReducedMotion();

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        showCloseButton={false}
        className="w-[min(20rem,85vw)] gap-0 overflow-hidden rounded-l-dialog pb-[env(safe-area-inset-bottom)]"
      >
        <SheetHeader className="sr-only">
          <SheetTitle>{label}</SheetTitle>
          <SheetDescription>이동할 기능 선택</SheetDescription>
        </SheetHeader>
        {header && (
          <div className="shrink-0 border-b border-border-subtle p-2 pt-[max(0.5rem,env(safe-area-inset-top))] max-md:hidden">
            {header}
          </div>
        )}
        <nav
          aria-label={label}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2"
          onClickCapture={(event) => {
            if ((event.target as HTMLElement).closest("a, button:not([data-nav-group-toggle])")) onOpenChange(false);
          }}
        >
          {/* The list trails the sheet by a beat so the panel reads as arriving, then filling in. */}
          <m.div
            initial={reduce ? false : { opacity: 0, x: 16 }}
            animate={{ opacity: 1, x: 0 }}
            transition={reduce ? { duration: 0 } : { ...M3_SPRING.expressive.defaultSpatial, delay: 0.06 }}
          >
            <ServerFeatureNavList
              items={items}
              active={active}
              onSelect={onSelect}
              groupLabels={groupLabels}
            />
          </m.div>
        </nav>
      </SheetContent>
    </Sheet>
  );
}
