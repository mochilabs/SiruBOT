"use client";

import Link from "next/link";
import { signOut } from "next-auth/react";
import { LogOut, ShieldCheck } from "lucide-react";

import { PageSection } from "@/components/layout/page-section";
import { ThemeSwitcher } from "@/components/theme-switcher";
import { Card } from "@/components/ui/card";
import { useThemeToggle } from "@/hooks/use-theme-toggle";
import { cn } from "@/lib/utils";

const ROW_CLASS =
  "flex w-full items-center gap-3 rounded-row px-3 py-2.5 text-left text-sm font-medium transition-colors duration-fast hover:bg-surface-2 pointer-coarse:min-h-11 disabled:opacity-50";

export function AccountSection({ isAdmin }: { isAdmin: boolean }) {
  const { mounted, currentTheme, toggleTheme } = useThemeToggle();
  const nextThemeLabel = currentTheme === "dark" ? "라이트 모드로 바꾸기" : "다크 모드로 바꾸기";

  return (
    <PageSection title="계정" className="mt-6 sm:mt-8">
      <Card>
        <div className="space-y-0.5">
          <button type="button" className={cn(ROW_CLASS, "text-foreground")} onClick={toggleTheme} disabled={!mounted}>
            <ThemeSwitcher theme={currentTheme} size={18} />
            {nextThemeLabel}
          </button>
          {isAdmin && (
            <Link href="/admin" className={cn(ROW_CLASS, "text-foreground")}>
              <ShieldCheck className="size-[18px]" aria-hidden />
              관리자 패널
            </Link>
          )}
          <button
            type="button"
            className={cn(ROW_CLASS, "text-destructive hover:bg-destructive/10")}
            onClick={() => void signOut()}
          >
            <LogOut className="size-[18px]" aria-hidden />
            로그아웃
          </button>
        </div>
      </Card>
    </PageSection>
  );
}
