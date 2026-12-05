"use client";

import { useEffect, useRef, useState } from "react";

import { StubGate } from "@/app/design/dashboard/stub-gate";
import { ServerDashboard } from "@/components/servers/server-dashboard";
import { ServerSwitcher } from "@/components/servers/server-switcher";
import { STUB_GUILD_ID } from "@/lib/stub/guild-stub";

// 실제 대시보드를 가상 너비로 그린 뒤 스테이지에 맞게 줄여요.
const VIRTUAL_WIDTH = 1440;
const SCALE_MIN_WIDTH = 640;

export function HeroDashboardStage() {
	const containerRef = useRef<HTMLDivElement>(null);
	const [box, setBox] = useState({ width: 0, height: 0 });

	useEffect(() => {
		const element = containerRef.current;
		if (!element) return undefined;
		const observer = new ResizeObserver(([entry]) => {
			setBox({ width: entry.contentRect.width, height: entry.contentRect.height });
		});
		observer.observe(element);
		return () => observer.disconnect();
	}, []);

	const scaled = box.width >= SCALE_MIN_WIDTH;
	const scale = scaled && box.width > 0 ? box.width / VIRTUAL_WIDTH : 1;

	return (
		<div ref={containerRef} className="relative h-full w-full overflow-hidden bg-background">
			<div
				className="origin-top-left"
				style={{
					width: scaled ? VIRTUAL_WIDTH : "100%",
					height: scaled && scale > 0 ? box.height / scale : "100%",
					transform: scaled ? `scale(${scale})` : undefined,
				}}
			>
				<StubGate>
					<h1 className="sr-only">데모 서버</h1>
					<ServerDashboard
						guildId={STUB_GUILD_ID}
						manageable
						guildName="데모 서버"
						switcher={<ServerSwitcher variant="sidebar" guildId={STUB_GUILD_ID} guildName="데모 서버" icon={null} />}
						mobileSwitcher={<ServerSwitcher variant="compact" guildId={STUB_GUILD_ID} guildName="데모 서버" icon={null} />}
					/>
				</StubGate>
			</div>
		</div>
	);
}
