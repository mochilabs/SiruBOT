"use client";

import { useEffect, useState } from "react";

const STORAGE_KEY = "siru:last-server";
const SERVER_ID = /^\d{5,25}$/;

export function rememberLastServer(guildId: string): void {
	try {
		window.localStorage.setItem(STORAGE_KEY, guildId);
	} catch {
		// 저장소가 막힌 브라우저에서는 서버 목록으로 가는 기본 동작을 유지해요
	}
}

export function useLastServerHref(): string {
	const [href, setHref] = useState("/servers");
	useEffect(() => {
		try {
			const id = window.localStorage.getItem(STORAGE_KEY);
			if (id && SERVER_ID.test(id)) setHref(`/servers/${id}`);
		} catch {
			// 위와 같은 이유로 기본값을 써요
		}
	}, []);
	return href;
}
