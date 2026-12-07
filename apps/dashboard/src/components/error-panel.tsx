"use client";


import { ErrorRoom } from "@/components/error-room";
import { RetryCtaIcon } from "@/components/home/cta-icons";
import { StatusScreen } from "@/components/status-screen";
import { Button } from "@/components/ui/button";

interface ErrorPanelProps {
  title?: string;
  message?: string;
  onRetry?: () => void;
  className?: string;
}

export function ErrorPanel({
  title = "데이터를 불러오지 못했어요",
  message = "잠시 후 다시 시도해 주세요.",
  onRetry,
  className
}: ErrorPanelProps) {
  return (
    <StatusScreen
      inline
      className={className}
      title={title}
      description={message}
      illustration={<ErrorRoom className="block h-auto w-full" />}
      actions={
        onRetry && (
          <Button variant="cta" className="group/cta h-11 gap-2.5 px-8 text-base font-bold" onClick={onRetry}>
            <RetryCtaIcon />
            다시 시도하기
          </Button>
        )
      }
    />
  );
}
