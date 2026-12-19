"use client";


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
          <ServerFeatureNavList
            items={items}
            active={active}
            onSelect={onSelect}
            groupLabels={groupLabels}
          />
        </nav>
      </SheetContent>
    </Sheet>
  );
}
