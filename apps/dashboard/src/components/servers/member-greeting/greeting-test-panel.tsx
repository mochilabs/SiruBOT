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
        notifyApiError(err, "테스트 전송을 요청하지 못했어요.");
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
            테스트 전송 결과를 기다리는 중...
          </p>
        )}
      </div>
      <p className="text-sm text-muted-foreground">
        {ready
          ? "저장된 설정대로 본인 멤버 카드를 그려 메시지 채널에 보내요."
          : "테스트 전송은 저장된 설정으로 진행돼요. 저장한 뒤 활성화와 채널이 준비되면 보낼 수 있어요."}
      </p>
      {!pending &&
        result &&
        (result.ok ? (
          <p className="text-xs text-success">
            테스트 메시지를 전송했어요. Discord 채널을 확인해 주세요.
          </p>
        ) : (
          <p role="alert" className="text-xs text-destructive">
            {result.timedOut
              ? "테스트 전송 결과를 확인하지 못했어요. Discord 채널을 직접 확인해 주세요."
              : (result.error ?? "테스트 전송에 실패했어요.")}
          </p>
        ))}
    </div>
  );
}
