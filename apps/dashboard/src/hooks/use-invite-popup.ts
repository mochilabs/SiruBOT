"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { signIn, useSession } from "next-auth/react";
import { type OnboardingIntentId } from "@sirubot/utils/onboarding";

import { toast } from "@/components/ui/toast";
import { useWindowClass } from "@/hooks/use-window-class";
import {
	clearInviteNonce,
	INVITE_POPUP_NAME,
	inviteCompletePath,
	inviteSignInParams,
	onboardingPath,
	parseInviteMessage,
	popupFeatures,
	prepareInvite,
} from "@/lib/invite-popup";

const CLOSED_POLL_MS = 500;

export interface OpenInviteOptions {
	guildId?: string;
	intents?: readonly OnboardingIntentId[];
}

export function useInvitePopup() {
	const router = useRouter();
	const { status } = useSession();
	const compact = useWindowClass() === "compact";
	const [pending, setPending] = useState(false);
	const cleanupRef = useRef<(() => void) | null>(null);

	useEffect(() => () => cleanupRef.current?.(), []);

	const openInvite = useCallback(
		(options: OpenInviteOptions = {}) => {
			cleanupRef.current?.();
			if (status !== "authenticated") {
				void signIn("discord", { redirectTo: inviteCompletePath(options.intents ?? []) }, inviteSignInParams(options.guildId));
				return;
			}
			const { url, nonce } = prepareInvite(options);
			const coarse = window.matchMedia("(pointer: coarse)").matches;
			if (compact || coarse) {
				window.location.assign(url);
				return;
			}
			const popup = window.open(url, INVITE_POPUP_NAME, popupFeatures(window));
			if (!popup) {
				window.location.assign(url);
				return;
			}

			setPending(true);
			const stop = () => {
				window.removeEventListener("message", onMessage);
				clearInterval(timer);
				cleanupRef.current = null;
				setPending(false);
			};
			const onMessage = (event: MessageEvent) => {
				const message = parseInviteMessage(event, { origin: window.location.origin, popup, nonce });
				if (!message) return;
				stop();
				clearInviteNonce();
				if (message.error) {
					if (message.error === "access_denied") toast.error("초대를 취소했어요", "다시 시도하려면 초대 버튼을 눌러 주세요.");
					else toast.error("봇을 초대하지 못했어요", "잠시 후 다시 시도해 주세요.");
					return;
				}
				if (message.guildId) router.push(onboardingPath(message.guildId, message.intents));
			};
			window.addEventListener("message", onMessage);
			const timer = setInterval(() => {
				if (popup.closed) stop();
			}, CLOSED_POLL_MS);
			cleanupRef.current = stop;
		},
		[compact, router, status],
	);

	return { openInvite, pending };
}
