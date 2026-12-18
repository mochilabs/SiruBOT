"use client";

import { useState } from "react";

import { SendFlyIcon } from "@/components/motion/form-icons";
import { Button } from "@/components/ui/button";
import { notifyApiError } from "@/lib/notify";
import { withPending } from "@/lib/with-pending";
import type { GreetingTestResult } from "@/types/member-greeting";
interface GreetingTestPanelProps {
  ready: boolean;
  pending: boolean;
  result: GreetingTestResult | null;
  onTest: () => Promise<void>;
}

export function GreetingTestPanel({
  ready,
  pending,
  result,
  onTest,
}: GreetingTestPanelProps) {
  const [sendingTest, setSendingTest] = useState(false);
  const [sendBurst, setSendBurst] = useState(0);

  const handleTest = async () => {
    await withPending(setSendingTest, async () => {
      try {
        await onTest();
      } catch (err) {
        notifyApiError(err, "테스트 전송 요청 실패");
      }
    });
  };

  return (
    <div className="space-y-2 border-t border-border-subtle pt-5">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="secondary"
          size="sm"
          icon={<SendFlyIcon burstKey={sendBurst} size={14} />}
          loading={sendingTest || pending}
          disabled={!ready}
          onClick={() => {
            setSendBurst((n) => n + 1);
            void handleTest();
          }}
        >
          테스트 전송
        </Button>
        {pending && (
          <p className="text-xs text-muted-foreground">
            전송 결과 대기 중...
          </p>
        )}
      </div>
      <p className="text-sm text-muted-foreground">
        {ready
          ? "저장된 설정으로 본인 프로필 테스트 발송"
          : "활성화 및 채널 저장 후 사용 가능"}
      </p>
      {!pending &&
        result &&
        (result.ok ? (
          <p className="text-xs text-success">
            전송 완료 — Discord 채널을 확인해 주세요.
          </p>
        ) : (
          <p role="alert" className="text-xs text-destructive">
            {result.timedOut
              ? "전송 결과를 확인하지 못했어요. Discord 채널을 확인해 주세요."
              : (result.error ?? "테스트 전송 실패")}
          </p>
        ))}
    </div>
  );
}
