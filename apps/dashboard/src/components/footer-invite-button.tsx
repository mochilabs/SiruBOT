"use client";

import { InviteCtaIcon } from "@/components/home/cta-icons";
import { buttonVariants } from "@/components/ui/button-variants";
import { useInvitePopup } from "@/hooks/use-invite-popup";
import { cn } from "@/lib/utils";

export function FooterInviteButton() {
	const { openInvite } = useInvitePopup();
	return (
		<button
			type="button"
			onClick={() => openInvite()}
			className={cn(buttonVariants({ variant: "secondary" }), "group/cta h-11 shrink-0 gap-1.5 px-4 text-sm font-bold active:scale-[0.97] sm:h-10 sm:px-5")}
		>
			<InviteCtaIcon size={16} />
			<span className="sm:hidden">초대하기</span>
			<span className="hidden sm:inline">시루봇 초대하기</span>
		</button>
	);
}
