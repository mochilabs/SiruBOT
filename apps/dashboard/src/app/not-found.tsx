"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, Home } from "lucide-react";

import { NotFoundRoom } from "@/components/not-found-room";
import { StatusScreen, statusSecondaryActionClass } from "@/components/status-screen";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export default function NotFound() {
  const router = useRouter();

  const handleBack = () => {
    if (window.history.length > 1) {
      window.history.back();
    } else {
      router.push("/");
    }
  };

  return (
    <StatusScreen
      title="페이지를 찾을 수 없음"
      illustration={<NotFoundRoom className="w-full" />}
      actions={
        <>
          <Link href="/" className={cn(buttonVariants({ variant: "cta" }), "h-11 gap-2.5 px-8 text-base font-bold")}>
            <Home className="h-5 w-5" aria-hidden />
            홈으로 가기
          </Link>
          <button type="button" onClick={handleBack} className={statusSecondaryActionClass}>
            <ChevronLeft className="h-4 w-4 transition-transform duration-fast group-hover:-translate-x-0.5" aria-hidden />
            이전으로 가기
          </button>
        </>
      }
    />
  );
}
