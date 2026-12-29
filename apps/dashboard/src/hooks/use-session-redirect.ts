"use client";

import { useCallback, useEffect } from "react";
import { useRouter } from "next/navigation";

import { loginPath } from "@/lib/login-path";

// Keeps ?tab= and similar state so the user lands back on the screen they left, not the page root.
export function withCurrentQuery(callbackUrl: string): string {
	if (typeof window === "undefined" || callbackUrl.includes("?")) return callbackUrl;
	return window.location.pathname === callbackUrl ? `${callbackUrl}${window.location.search}` : callbackUrl;
}

export function useSessionExpiredRedirect(expired: boolean, callbackUrl: string): () => void {
	const router = useRouter();
	const redirectToLogin = useCallback(() => {
		router.push(loginPath(withCurrentQuery(callbackUrl)));
	}, [router, callbackUrl]);

	useEffect(() => {
		if (expired) redirectToLogin();
	}, [expired, redirectToLogin]);

	return redirectToLogin;
}