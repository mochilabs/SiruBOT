"use client";

import { useState } from "react";
import { useInView } from "react-intersection-observer";
import { Heart } from "lucide-react";

import { buttonVariants } from "@/components/ui/button-variants";
import { REPO } from "@/lib/commit-activity";
import { cn } from "@/lib/utils";

export function OpenSourceNote() {
  const [beating, setBeating] = useState(false);
  // 커지는 하트가 아니라 줄 전체를 지켜봐야 박동이 관찰을 다시 건드리지 않아요.
  const { ref } = useInView({ threshold: 1, triggerOnce: true, onChange: (inView) => inView && setBeating(true) });

  return (
    <section className="mt-16 flex flex-col items-center border-t border-border-subtle pt-12 text-center">
      <h2 className="break-keep text-xl font-bold tracking-[-0.02em] text-foreground sm:text-2xl">여기까지 보셨네요, 같이 만들래요?</h2>
      <p className="mt-2 break-keep text-sm text-muted-foreground">오타 하나 고치는 PR도, 버그 제보 한 줄도 반가워요.</p>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <a href={`https://github.com/${REPO}`} target="_blank" rel="noopener noreferrer" className={cn(buttonVariants({ variant: "cta" }), "pointer-coarse:min-h-11")}>
          코드 보러 가기
        </a>
        <a
          href={`https://github.com/${REPO}/issues`}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(buttonVariants({ variant: "ghost" }), "pointer-coarse:min-h-11")}
        >
          이슈 남기기
        </a>
      </div>
      <p ref={ref} onMouseEnter={() => setBeating(true)} className="mt-10 flex flex-wrap items-center justify-center gap-1.5 text-xs text-muted-foreground">
        Made with
        <span className={cn("inline-flex text-primary-text", beating && "motion-safe:animate-heartbeat")} onAnimationEnd={() => setBeating(false)}>
          <Heart size={14} className="fill-current" role="img" aria-label="love" />
        </span>
        by 시루봇을 만드는 사람들
      </p>
    </section>
  );
}
