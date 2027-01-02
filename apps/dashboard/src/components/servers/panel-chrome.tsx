"use client";

import type { HTMLAttributes, ReactNode } from "react";
import { createContext, useContext, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AlertCircle, LogIn, X } from "lucide-react";

import { InfoBox, WarningBox } from "@/components/primitives/notice-box";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { ApiError } from "@/lib/api-error";
import { loginPath } from "@/lib/login-path";
import { cn } from "@/lib/utils";

export const PanelNavIcon = createContext<ReactNode>(null);
/** One-line description of the feature shown under the page title. */
export const PanelDescription = createContext<string | undefined>(undefined);
/** Switches the server page to another tab (keeps the unsaved-changes guard); null outside the server page. */
export const SelectServerTab = createContext<((tab: string) => void) | null>(null);

export { InfoBox, WarningBox };

export function PanelHeader({
  title,
  description,
  action,
  page = false,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  page?: boolean;
}) {
  const navIcon = useContext(PanelNavIcon);
  const titleSize = page ? "text-3xl" : "text-xl sm:text-2xl";
  return (
    <header data-slot="panel-header" className="flex min-w-0 flex-col gap-1 break-words">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 className={cn("flex min-w-0 items-center gap-2 font-bold tracking-[-0.02em] text-foreground", titleSize)}>
          {navIcon && !page && (
            <span aria-hidden className={cn("flex shrink-0 items-center justify-center text-primary-text", "size-6 [&_svg]:size-5")}>
              {navIcon}
            </span>
          )}
          {title}
        </h2>
        {action && <div className="ml-auto flex max-w-full shrink-0 flex-wrap items-center gap-2">{action}</div>}
      </div>
      {description && <p className="max-w-2xl text-sm font-medium text-pretty text-muted-foreground">{description}</p>}
    </header>
  );
}

export function RetryLink({ onRetry, className }: { onRetry: () => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={onRetry}
      className={cn(buttonVariants({ variant: "link" }), "font-semibold", className)}
    >
      다시 시도
    </button>
  );
}

export function ChannelListError({ error, onRetry }: { error: ApiError; onRetry: () => void }) {
  return (
    <WarningBox>
      채널 목록을 불러오지 못했어요. ({error.message}){" "}
      <RetryLink onRetry={onRetry} />
    </WarningBox>
  );
}

export const FEATURE_CARD_CLASS = "gap-6 overflow-visible";

const FRAME_CLASS = "bg-transparent shadow-none";
const CONTENT_CARD_CLASS =
  "flex flex-col gap-6 rounded-card bg-card p-4 shadow-sm sm:p-5 has-[[data-feature-section]]:bg-transparent has-[[data-feature-section]]:p-0 has-[[data-feature-section]]:shadow-none";

export function FeaturePageFrame({ header, children, bare, ...rest }: { header: ReactNode; children: ReactNode; bare?: boolean } & Omit<HTMLAttributes<HTMLDivElement>, "children">) {
  return (
    <Card padding="none" className={cn("min-w-0", FEATURE_CARD_CLASS, FRAME_CLASS)} {...rest}>
      <div className="-mb-2">{header}</div>
      {bare ? children : <div className={CONTENT_CARD_CLASS}>{children}</div>}
    </Card>
  );
}

export function PanelLoadingBody({ label }: { label?: string }) {
  return (
    <div className="grid gap-6 sm:grid-cols-2" {...(label ? { role: "status", "aria-label": label } : { "aria-hidden": true })}>
      {[0, 1, 2, 3].map((field) => (
        <div key={field} className="space-y-2">
          <Skeleton.Line width="5rem" height="h-4" />
          <Skeleton.Line width="100%" height="h-9" />
          <Skeleton.Line width="65%" height="h-3.5" />
        </div>
      ))}
    </div>
  );
}

export function PanelLoading({ label, decorative = false }: { label: string; decorative?: boolean }) {
  return (
    <FeaturePageFrame
      {...(decorative ? { "aria-hidden": true } : { role: "status", "aria-label": label })}
      header={
        <div className="space-y-2">
          <Skeleton.Line width="9rem" height="h-9" />
          <Skeleton.Line width="16rem" height="h-4" />
        </div>
      }
    >
      <PanelLoadingBody />
    </FeaturePageFrame>
  );
}

function noticeStorageKey(pathname: string, code: number): string {
  return `siru:error-note:${pathname}:${code}`;
}

function readNoticeDismissed(key: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.sessionStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

function writeNoticeDismissed(key: string): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(key, "1");
  } catch {
  }
}

export function PanelError({
  error,
  onRetry,
}: {
  error: ApiError;
  onRetry: () => void;
}) {
  const pathname = usePathname();
  const [dismissed, setDismissed] = useState(false);
  const storageKey = noticeStorageKey(pathname, error.status ?? 0);

  useEffect(() => {
    setDismissed(readNoticeDismissed(storageKey));
  }, [storageKey]);

  if (error.status === 401) {
    return (
      <div className="flex flex-col gap-3">
        <p className="flex items-center gap-2 text-sm text-destructive">
          <AlertCircle size={16} aria-hidden />
          {error.message}
        </p>
        <Link
          href={loginPath(pathname)}
          className={cn(
            buttonVariants({ variant: "primary", size: "sm" }),
            "w-fit",
          )}
        >
          <LogIn size={14} aria-hidden />
          다시 로그인
        </Link>
      </div>
    );
  }

  const handleDismiss = () => {
    writeNoticeDismissed(storageKey);
    setDismissed(true);
  };

  if (error.retryable) {
    if (dismissed) {
      return (
        <p className="text-xs text-muted-foreground">
          {error.message}{" "}
          <RetryLink onRetry={onRetry} />
        </p>
      );
    }

    return (
      <div
        role="status"
        className="flex items-start gap-3 rounded-control border border-warning/30 bg-warning/5 px-4 py-3"
      >
        <div className="min-w-0 flex-1 space-y-1 text-xs text-warning">
          <p className="flex items-center gap-1.5">
            <AlertCircle size={14} aria-hidden className="shrink-0" />
            {error.message}
          </p>
          <RetryLink onRetry={onRetry} />
        </div>
        <Button
          variant="ghost"
          size="sm"
          icon={<X size={14} aria-hidden />}
          onClick={handleDismiss}
          aria-label="오류 안내 닫기"
        />
      </div>
    );
  }

  return (
    <p role="alert" className="flex items-center gap-2 text-sm text-destructive">
      <AlertCircle size={16} aria-hidden />
      {error.message}
    </p>
  );
}
