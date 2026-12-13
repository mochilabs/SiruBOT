"use client";

import type { HTMLAttributes, ReactNode } from "react";
import { createContext, useContext, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AlertCircle, LogIn, Menu, X } from "lucide-react";

import { InfoBox, WarningBox } from "@/components/primitives/notice-box";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { ApiError } from "@/lib/api-error";
import { cn } from "@/lib/utils";

export const PanelNavIcon = createContext<ReactNode>(null);
export const OpenFeatureMenu = createContext<(() => void) | null>(null);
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
  const openMenu = useContext(OpenFeatureMenu);
  const titleSize = page ? "text-3xl sm:text-4xl" : "text-xl sm:text-2xl";
  return (
    <header data-slot="panel-header" className="flex min-w-0 flex-col gap-1 break-words">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        {openMenu && (
          <button
            type="button"
            aria-label={`기능 메뉴 열기, 현재 ${title}`}
            onClick={openMenu}
            className={cn("-mx-2.5 -my-1.5 flex min-h-11 min-w-0 items-center gap-2.5 rounded-control px-2.5 text-left font-bold tracking-[-0.02em] text-foreground transition-control duration-fast hover:bg-surface-2 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring expanded:hidden", titleSize)}
          >
            <Menu size={page ? 24 : 18} aria-hidden className="shrink-0 text-muted-foreground" />
            <span className="truncate">{title}</span>
          </button>
        )}
        <h2 className={cn("flex min-w-0 items-center gap-2.5 font-bold tracking-[-0.02em] text-foreground", titleSize, openMenu && "max-expanded:sr-only")}>
          {navIcon && (
            <span aria-hidden className={cn("flex shrink-0 items-center justify-center text-primary-text", page ? "size-8 [&_svg]:size-7" : "size-6 [&_svg]:size-5")}>
              {navIcon}
            </span>
          )}
          {title}
        </h2>
        {action && <div className="ml-auto flex max-w-full shrink-0 flex-wrap items-center gap-2">{action}</div>}
      </div>
      {description && <p className={cn("font-medium text-muted-foreground", page ? "text-sm sm:text-base" : "text-sm")}>{description}</p>}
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

export function FeaturePageFrame({ header, children, ...rest }: { header: ReactNode; children: ReactNode } & Omit<HTMLAttributes<HTMLDivElement>, "children">) {
  return (
    <div className="flex min-w-0 flex-col gap-4 sm:gap-6" {...rest}>
      {header}
      <Card padding="lg" className={FEATURE_CARD_CLASS}>
        {children}
      </Card>
    </div>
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
          href={`/api/auth/signin?callbackUrl=${encodeURIComponent(pathname)}`}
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
