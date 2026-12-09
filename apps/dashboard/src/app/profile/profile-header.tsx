import { Avatar } from "@/components/ui/avatar";
import { formatTotalDuration } from "@/lib/playlist-format";
import type { ProfileMusicStats } from "@/lib/profile-stats";

interface ProfileHeaderProps {
  user: { name: string; image: string | null };
  music: ProfileMusicStats;
}

function HeaderStat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="flex items-baseline gap-1.5">
      <dt className="text-xs text-muted-foreground/70">{label}</dt>
      <dd className="font-bold tabular-nums text-foreground">{value}</dd>
      {note && <span className="text-xs text-muted-foreground/70">{note}</span>}
    </div>
  );
}

export function ProfileHeader({ user, music }: ProfileHeaderProps) {
  return (
    <header className="mb-8 flex items-center gap-4 sm:gap-6">
      <Avatar src={user.image} alt="" fallback={user.name} size="lg" />
      <div className="min-w-0 space-y-2">
        <div>
          <p className="text-sm font-medium text-muted-foreground/80">내 프로필</p>
          <h1 className="truncate text-3xl font-bold tracking-[-0.02em] text-foreground sm:text-4xl lg:text-5xl">{user.name}</h1>
        </div>
        <dl className="flex flex-wrap gap-x-5 gap-y-1">
          <HeaderStat label="플레이리스트 수" value={music.playlistCount.toLocaleString("ko-KR")} />
          <HeaderStat label="총 신청 곡" value={music.requestedCount.toLocaleString("ko-KR")} />
          <HeaderStat
            label="청취 시간"
            value={formatTotalDuration(music.listenMs)}
            note={music.listenSampled ? "(최근 500곡 기준)" : undefined}
          />
        </dl>
      </div>
    </header>
  );
}
