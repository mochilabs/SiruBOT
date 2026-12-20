import { Fragment } from "react";

import Container from "@/components/container";
import { ListDetailLayout } from "@/components/layout/list-detail-layout";
import { AppShellMarker, ShellCorner } from "@/components/navbar/sidebar-chrome";
import { SERVER_TAB_GROUPS, SERVER_TABS } from "@/components/servers/server-tabs";
import { Card } from "@/components/ui/card";
import { Skeleton, SkeletonCircle } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

const FEATURE_LIST_SKELETON_GROUPS = [4, 3, 5] as const;

// Mirrors server-dashboard's app shell (window sidebar + padded detail) so the page swaps in without a jump.
export default function ServerDashboardLoading() {
  return (
    <Container wide appShell>
      <AppShellMarker />
      <section aria-busy="true" aria-label="서버 대시보드">
        <span role="status" className="sr-only">
          대시보드를 불러오고 있어요...
        </span>

        <ListDetailLayout
          compactView="detail"
          className="expanded:gap-0"
          list={
          <div
            aria-hidden
            data-shell-sidebar
            className="flex w-full flex-col gap-3 bg-surface-1 p-3 expanded:sticky expanded:top-(--navbar-h) expanded:h-[calc(100svh-var(--navbar-h))] expanded:border-r expanded:border-border-subtle"
          >
            <div className="flex min-h-12 shrink-0 items-center gap-3 rounded-control bg-surface-2 px-3 py-1">
              <Skeleton className="size-8 shrink-0 rounded-guild" />
              <Skeleton.Line width="7rem" height="h-5" />
            </div>
            <div className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-hidden">
              {SERVER_TABS.map((item, idx) => (
                <Fragment key={item.key}>
                  {item.group !== SERVER_TABS[idx - 1]?.group && SERVER_TAB_GROUPS[item.group] && (
                    <div className={cn("px-2.5 pb-1", idx === 0 ? "pt-1" : "pt-4")}>
                      <Skeleton.Line width="2.5rem" height="h-3" />
                    </div>
                  )}
                  <div className="flex items-center gap-3 px-3.5 py-2">
                    <SkeletonCircle size="h-4 w-4" />
                    <Skeleton.Line width={`${Math.max(2.5, item.label.length * 0.75)}rem`} height="h-4" />
                  </div>
                </Fragment>
              ))}
            </div>
          </div>
          }
          detail={
          <div className="w-full min-w-0">
            <ShellCorner />
            <div aria-hidden className="animate-page-in flex flex-col gap-4 sm:gap-6 expanded:px-8 expanded:pt-8 expanded:pb-16 large:px-12">
              <div className="space-y-2">
                <Skeleton.Line width="9rem" height="h-9" />
                <Skeleton.Line width="16rem" height="h-4" />
              </div>
              <Skeleton className="h-11 w-full rounded-control" />
              <Card padding="lg" className="gap-6 overflow-visible">
                <div className="flex flex-col gap-5">
                  {FEATURE_LIST_SKELETON_GROUPS.map((rows, groupIdx) => (
                    <div
                      key={groupIdx}
                      className="flex flex-col gap-2 border-t border-border-subtle pt-5 first:border-t-0 first:pt-0"
                    >
                      <div className="flex items-center justify-between px-3">
                        <Skeleton.Line width="3.5rem" height="h-3.5" />
                        {groupIdx > 0 && (
                          <div className="flex items-center gap-2.5">
                            <Skeleton.Line width="2rem" height="h-4" />
                            <Skeleton className="h-6 w-11 rounded-full" />
                          </div>
                        )}
                      </div>
                      <div className="space-y-1">
                        {Array.from({ length: rows }).map((_, rowIdx) => (
                          <div key={rowIdx} className="flex items-center gap-3 px-3 py-2.5">
                            <Skeleton className="size-4 shrink-0 rounded-control" />
                            <div className="flex flex-1 flex-col gap-1 sm:flex-row sm:items-center sm:gap-3">
                              <Skeleton.Line width="6rem" height="h-4" />
                              <Skeleton.Line width="10rem" height="h-3.5" />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </Card>
            </div>
          </div>
          }
        />
      </section>
    </Container>
  );
}
