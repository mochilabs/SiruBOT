"use client";


import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";

import {
  type ServerFeatureItem,
  ServerFeatureNavList,
} from "./server-feature-sidebar";

interface ServerMobileNavProps {
  items: readonly ServerFeatureItem[];
  active: string;
  onSelect: (key: string) => void;
  groupLabels: Readonly<Record<string, string>>;
  header?: React.ReactNode;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function ServerMobileNav({
  items,
  active,
  onSelect,
  groupLabels,
  header,
  open,
  onOpenChange,
}: ServerMobileNavProps) {

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="left"
        showCloseButton={false}
        className="w-[min(20rem,85vw)] gap-0 overflow-hidden rounded-r-dialog pb-[env(safe-area-inset-bottom)]"
      >
        <SheetHeader className="sr-only">
          <SheetTitle>서버 설정 기능</SheetTitle>
          <SheetDescription>바꾸고 싶은 기능을 골라요.</SheetDescription>
        </SheetHeader>
        {header && (
          <div className="shrink-0 border-b border-border-subtle p-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
            {header}
          </div>
        )}
        <nav
          aria-label="서버 설정 기능"
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2"
          onClickCapture={(event) => {
            if ((event.target as HTMLElement).closest("a, button")) onOpenChange(false);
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
