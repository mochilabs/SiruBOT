"use client";

import { useMemo, useState } from "react";
import { useSession } from "next-auth/react";
import { ChevronDown, Search, Server } from "lucide-react";

import Container from "@/components/container";
import { ErrorPanel } from "@/components/error-panel";
import { PageHeader } from "@/components/layout/page-header";
import { PageSection } from "@/components/layout/page-section";
import { EmptyState } from "@/components/primitives/empty-state";
import { GuildCard, SERVERS_GRID_CLASS, SOFT_PRIMARY_LINK_CLASS } from "@/components/servers/guild-card";
import type { EnrichedGuild } from "@/components/servers/guild-card.types";
import { InviteRow } from "@/components/servers/invite-row";
import { ServersGridSkeleton, ServersPageSkeleton } from "@/components/servers/servers-page-skeleton";
import { Button, buttonVariants } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useAuthedSWR } from "@/lib/swr";
import { cn } from "@/lib/utils";
import { buildInviteUrl } from "@/utils";

const SEARCH_THRESHOLD = 8;
const INVITE_PREVIEW_COUNT = 5;

function InviteGroup({ guilds, searching }: { guilds: EnrichedGuild[]; searching: boolean }) {
    const isMobile = useMediaQuery("(max-width: 639px)");
    const [openOverride, setOpenOverride] = useState<boolean | null>(null);
    const [showAll, setShowAll] = useState(false);

    const open = searching || !isMobile || (openOverride ?? false);
    const truncated = !searching && !showAll && guilds.length > INVITE_PREVIEW_COUNT;
    const visible = truncated ? guilds.slice(0, INVITE_PREVIEW_COUNT) : guilds;
    const canToggleAll = !searching && guilds.length > INVITE_PREVIEW_COUNT;
    const title = (
        <>
            <span>초대할 수 있는 서버</span>
            <span className="ml-2 text-sm font-medium text-muted-foreground tabular-nums">{guilds.length.toLocaleString("ko-KR")}</span>
        </>
    );

    return (
        <section className="space-y-4">
            <h2 className="text-lg font-semibold text-foreground">
                {isMobile && !searching ? (
                    <button
                        type="button"
                        aria-expanded={open}
                        onClick={() => setOpenOverride(!open)}
                        className="flex w-full items-baseline text-left pointer-coarse:min-h-11"
                    >
                        {title}
                        <ChevronDown
                            size={16}
                            aria-hidden
                            className={cn("ml-auto self-center text-muted-foreground transition-transform duration-fast", open && "rotate-180")}
                        />
                    </button>
                ) : (
                    <span>{title}</span>
                )}
            </h2>
            {open && (
                <>
                    <ul className="space-y-0.5">
                        {visible.map((guild) => (
                            <InviteRow key={guild.id} guild={guild} inviteUrl={buildInviteUrl({ guildId: guild.id })} />
                        ))}
                    </ul>
                    {canToggleAll && (
                        <Button variant="ghost" size="sm" className="pointer-coarse:min-h-11" onClick={() => setShowAll(!showAll)}>
                            {showAll ? "접기" : `${guilds.length - INVITE_PREVIEW_COUNT}개 더 보기`}
                        </Button>
                    )}
                </>
            )}
        </section>
    );
}

export default function ServersPage() {
    const { status } = useSession();
    const [query, setQuery] = useState("");
    const { data, error, isLoading, mutate } = useAuthedSWR<{ guilds: EnrichedGuild[] }>("/api/servers", "/servers");

    const guilds = useMemo(() => data?.guilds ?? [], [data]);
    const normalizedQuery = query.trim().toLowerCase();
    const searching = normalizedQuery.length > 0;
    const { installed, invitable } = useMemo(() => {
        const matches = searching ? guilds.filter((g) => g.name.toLowerCase().includes(normalizedQuery)) : guilds;
        return {
            installed: matches.filter((g) => g.isInstalled),
            invitable: matches.filter((g) => !g.isInstalled),
        };
    }, [guilds, normalizedQuery, searching]);
    const hasInstalled = guilds.some((g) => g.isInstalled);
    const hasInvitable = guilds.some((g) => !g.isInstalled);

    if (status === "loading") {
        return (
            <Container>
                <ServersPageSkeleton />
            </Container>
        );
    }

    if (status === "unauthenticated") {
        return null;
    }

    return (
        <Container>
            <PageHeader title="어떤 서버로 갈까요?" description="관리할 서버를 고르거나 새로 초대해 주세요">
                {guilds.length > SEARCH_THRESHOLD && (
                    <InputGroup className="h-10 w-full lg:w-72">
                        <InputGroupAddon>
                            <Search aria-hidden />
                        </InputGroupAddon>
                        <InputGroupInput
                            type="search"
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                            placeholder="서버 이름으로 찾기"
                            aria-label="서버 검색"
                        />
                    </InputGroup>
                )}
            </PageHeader>

            {error ? (
                <ErrorPanel 
                        title="서버 목록 오류" 
                        message="서버 목록을 불러오는데 실패했어요." 
                        onRetry={() => mutate()} 
                    />
            ) : isLoading ? (
                <ServersGridSkeleton />
            ) : guilds.length === 0 ? (
                <section className="py-12">
                    <EmptyState
                        icon={Server}
                        title="관리할 수 있는 서버가 아직 없어요."
                        description="시루봇을 서버에 초대하거나, 관리 권한이 있는 서버에서 다시 시도해 주세요."
                        action={
                            <a
                                href={buildInviteUrl({})}
                                target="_blank"
                                rel="noopener noreferrer"
                                className={cn(buttonVariants(), "h-10 px-4 font-bold", SOFT_PRIMARY_LINK_CLASS)}
                            >
                                시루봇 초대하기
                            </a>
                        }
                    />
                </section>
            ) : (
                <div className="flex flex-col gap-6 sm:gap-8">
                    {hasInstalled ? (
                        <PageSection title="시루봇이 있는 서버" count={installed.length}>
                            {installed.length > 0 ? (
                                <div className={SERVERS_GRID_CLASS}>
                                    {installed.map((guild) => (
                                        <GuildCard key={guild.id} guild={guild} />
                                    ))}
                                </div>
                            ) : (
                                <p className="text-sm text-muted-foreground">검색 결과가 없어요.</p>
                            )}
                        </PageSection>
                    ) : (
                        <p className="text-sm text-muted-foreground">아직 시루봇이 있는 서버가 없어요. 아래에서 초대해 보세요.</p>
                    )}
                    {hasInvitable &&
                        (invitable.length > 0 ? (
                            <InviteGroup guilds={invitable} searching={searching} />
                        ) : (
                            <p className="text-sm text-muted-foreground">초대할 수 있는 서버 중 검색 결과가 없어요.</p>
                        ))}
                </div>
            )}
        </Container>
    );
}
