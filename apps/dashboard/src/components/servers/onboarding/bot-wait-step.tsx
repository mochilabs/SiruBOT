import Link from "next/link";
import { RefreshCw } from "lucide-react";

import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

interface BotWaitStepProps {
	expired: boolean;
	onRetry: () => void;
}

export function BotWaitStep({ expired, onRetry }: BotWaitStepProps) {
	if (!expired) {
		return (
			<Card padding="lg" role="status" aria-live="polite" className="items-center gap-4 text-center">
				<Skeleton className="size-12 rounded-full" />
				<div className="space-y-1">
					<p className="text-base font-semibold text-foreground">시루가 서버에 들어오길 기다리고 있어요</p>
					<p className="text-sm text-muted-foreground">보통 몇 초면 끝나요.</p>
				</div>
			</Card>
		);
	}

	return (
		<Card padding="lg" className="items-center gap-4 text-center">
			<div className="space-y-1">
				<p className="text-base font-semibold text-foreground">아직 시루가 보이지 않아요</p>
				<p className="text-sm text-muted-foreground">초대가 끝났는지 확인하고 다시 확인해 주세요.</p>
			</div>
			<div className="flex flex-wrap justify-center gap-2">
				<Button variant="cta" icon={<RefreshCw size={16} aria-hidden />} onClick={onRetry} className="pointer-coarse:min-h-11">
					다시 확인
				</Button>
				<Link href="/servers" className={buttonVariants({ variant: "ghost", className: "pointer-coarse:min-h-11" })}>
					서버 목록으로
				</Link>
			</div>
		</Card>
	);
}
