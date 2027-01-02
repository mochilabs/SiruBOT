"use client";

import type { ReactNode } from "react";
import { useEffect, useMemo } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { ChartBar, House, ListMusic, Server, User } from "lucide-react";

import type { EnrichedGuild } from "@/components/servers/guild-card.types";
import { requestGuardedNavigate } from "@/components/servers/unsaved-navigation-guard";
import {
	Command,
	CommandDialog,
	CommandEmpty,
	CommandGroup,
	CommandInput,
	CommandItem,
	CommandList,
	CommandShortcut,
} from "@/components/ui/command";
import { discordGuildIconUrl } from "@/lib/discord-cdn";
import { useAuthedSWR } from "@/lib/swr";
import { useUIStore } from "@/store/use-ui-store";

interface CommandItemData {
	id: string;
	label: string;
	icon: ReactNode;
	group: string;
	hint?: string;
	keywords?: string[];
	onSelect: () => void;
}

function PaletteGuildIcon({ guild }: { guild: EnrichedGuild }) {
	if (guild.icon) {
		return <Image src={discordGuildIconUrl(guild.id, guild.icon, 64)} alt="" width={20} height={20} className="size-5 shrink-0 rounded-guild object-cover" />;
	}
	return (
		<span aria-hidden className="flex size-5 shrink-0 items-center justify-center rounded-guild bg-surface-2 text-2xs font-semibold text-muted-foreground">
			{guild.name.slice(0, 1)}
		</span>
	);
}

const NAV_ICONS = {
	home: House,
	shards: Server,
	track: ChartBar,
	profile: User,
	playlists: ListMusic,
	servers: Server,
} as const;

export function GlobalCommandPalette() {
	const router = useRouter();
	const { status } = useSession();

	const open = useUIStore((s) => s.commandPaletteOpen);
	const setOpen = useUIStore((s) => s.setCommandPaletteOpen);

	useEffect(() => {
		const handler = (e: KeyboardEvent) => {
			if (!e.isComposing && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
				e.preventDefault();
				setOpen(!open);
			}
		};
		document.addEventListener("keydown", handler);
		return () => document.removeEventListener("keydown", handler);
	}, [open, setOpen]);

	const { data: serverList } = useAuthedSWR<{ guilds: EnrichedGuild[] }>(open ? "/api/servers" : null, null);

	const serverItems = useMemo<CommandItemData[]>(() => {
		const installed = (serverList?.guilds ?? []).filter((guild) => guild.isInstalled);
		const nav = (href: string) => () => requestGuardedNavigate(href, () => router.push(href));
		return installed.flatMap((guild) => {
			const icon = <PaletteGuildIcon guild={guild} />;
			const entries: CommandItemData[] = [];
			if (guild.isManageable) {
				entries.push({ id: `server-dashboard-${guild.id}`, label: guild.name, hint: "대시보드", keywords: [guild.name, "대시보드", "설정"], icon, group: "서버", onSelect: nav(`/servers/${guild.id}`) });
			}
			entries.push({ id: `server-player-${guild.id}`, label: guild.name, hint: "플레이어", keywords: [guild.name, "플레이어", "재생"], icon, group: "서버", onSelect: nav(`/player/${guild.id}`) });
			return entries;
		});
	}, [serverList, router]);

	const items = useMemo<CommandItemData[]>(() => {
		const authenticated = status === "authenticated";
		const nav = (href: string) => () => requestGuardedNavigate(href, () => router.push(href));
		const icon = (name: keyof typeof NAV_ICONS) => {
			const Icon = NAV_ICONS[name];
			return <Icon size={16} aria-hidden />;
		};

		const list: CommandItemData[] = [
			{ id: "go-home", label: "홈", icon: icon("home"), group: "이동", onSelect: nav("/") },
			{ id: "go-shards", label: "서버 상태", icon: icon("shards"), group: "이동", onSelect: nav("/shards") },
			{ id: "go-track", label: "음악 차트", icon: icon("track"), group: "이동", onSelect: nav("/track") },
		];

		if (authenticated) {
			list.push(
				{ id: "go-profile", label: "내 프로필", icon: icon("profile"), group: "이동", onSelect: nav("/profile") },
				{ id: "go-playlists", label: "플레이리스트", icon: icon("playlists"), group: "이동", onSelect: nav("/playlists") },
				{ id: "go-servers", label: "서버 관리", icon: icon("servers"), group: "이동", onSelect: nav("/servers") },
			);
		}

		return list;
	}, [status, router]);

	const handleSelect = (itemValue: string) => {
		const item = items.find((i) => i.id === itemValue) ?? serverItems.find((i) => i.id === itemValue);
		if (item) {
			item.onSelect();
			setOpen(false);
		}
	};

	return (
		<CommandDialog open={open} onOpenChange={(next) => setOpen(next)} title="명령 팔레트" description="페이지 또는 서버로 이동">
			<Command>
				<CommandInput placeholder="페이지 또는 서버 검색" />
				<CommandList>
					<CommandEmpty>검색 결과가 없어요. 다른 이름으로 검색해 주세요.</CommandEmpty>
					<CommandGroup heading="이동">
						{items.map((item) => (
							<CommandItem key={item.id} value={item.id} keywords={[item.label]} onSelect={handleSelect}>
								{item.icon}
								{item.label}
							</CommandItem>
						))}
					</CommandGroup>
					{serverItems.length > 0 && (
						<CommandGroup heading="서버">
							{serverItems.map((item) => (
								<CommandItem key={item.id} value={item.id} keywords={item.keywords} onSelect={handleSelect}>
									{item.icon}
									<span className="min-w-0 flex-1 truncate">{item.label}</span>
									<CommandShortcut className="tracking-normal">{item.hint}</CommandShortcut>
								</CommandItem>
							))}
						</CommandGroup>
					)}
				</CommandList>
			</Command>
		</CommandDialog>
	);
}
