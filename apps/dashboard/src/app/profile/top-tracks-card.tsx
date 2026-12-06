"use client";

import Image from "next/image";

import { RevealGroup, RevealItem } from "@/components/motion/reveal";
import { EmptyState } from "@/components/primitives/empty-state";
import { MockThumbnail } from "@/components/primitives/mock-thumbnail";
import { TrackTitleLink } from "@/components/track-title-link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { ProfileTopTrack } from "@/lib/profile-stats";

export function TopTracksCard({ tracks }: { tracks: ProfileTopTrack[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>자주 들은 트랙 5곡</CardTitle>
      </CardHeader>
      <CardContent>
        {tracks.length > 0 ? (
          <RevealGroup className="space-y-0.5">
            {tracks.map((track, i) => (
              <RevealItem key={`${track.title}-${track.artist}-${i}`}>
                <div className="group/track relative -mx-3 flex items-center gap-3 rounded-row px-3 py-2.5 transition-colors duration-fast hover:bg-surface-2">
                  <span className="hidden w-6 shrink-0 justify-center text-sm font-medium tabular-nums text-muted-foreground sm:flex">
                    {i + 1}
                  </span>
                  <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-control bg-muted/20">
                    {track.thumbnail ? (
                      <Image src={track.thumbnail} alt="" fill sizes="48px" unoptimized className="object-cover" />
                    ) : (
                      <MockThumbnail className="h-full w-full" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-base font-semibold text-foreground" title={track.title}>
                      <TrackTitleLink url={track.url} title={track.title} />
                    </p>
                    <p className="truncate text-xs text-muted-foreground/70" title={track.artist}>
                      {track.artist}
                    </p>
                  </div>
                  <span className="shrink-0 text-sm font-medium tabular-nums text-muted-foreground">
                    {track.count.toLocaleString("ko-KR")}회
                  </span>
                </div>
              </RevealItem>
            ))}
          </RevealGroup>
        ) : (
          <EmptyState size="sm" title="아직 신청 기록이 없어요." description="디스코드에서 첫 곡을 신청하면 여기에 기록돼요." />
        )}
      </CardContent>
    </Card>
  );
}
