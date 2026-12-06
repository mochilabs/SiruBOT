"use client";

import { StatCard } from "@/components/data/stat-card";
import { PageHeader } from "@/components/layout/page-header";
import { PageSection } from "@/components/layout/page-section";
import { RevealGroup, RevealItem } from "@/components/motion/reveal";
import { formatTotalDuration } from "@/lib/playlist-format";
import type {
  ProfileAttendance,
  ProfileBirthday,
  ProfileGamesStats,
  ProfileHoroscope,
  ProfileMusicStats,
} from "@/lib/profile-stats";

import { AttendanceCard } from "./attendance-card";
import { BirthdayAnnounceCard } from "./birthday-announce-card";
import { BirthdayCard } from "./birthday-card";
import { FortuneCard } from "./fortune-card";
import { GamesCard } from "./games-card";
import { TopTracksCard } from "./top-tracks-card";
import { TtsVoiceCard } from "./tts-voice-card";

export interface ProfileViewProps {
  user: { id: string; name: string; image: string | null };
  birthday: ProfileBirthday;
  fortune: ProfileHoroscope | null;
  music: ProfileMusicStats;
  games: ProfileGamesStats;
  attendance: ProfileAttendance;
}

export function ProfileView({ user, birthday, fortune, music, games, attendance }: ProfileViewProps) {
  const hasBirthday = birthday.month != null && birthday.day != null;

  return (
    <>
      <PageHeader title="내 프로필" description={user.name ? `${user.name}님의 프로필이에요.` : undefined} />

      <div className="flex flex-col gap-6 sm:gap-8">
        <RevealGroup className="grid gap-6 md:grid-cols-2" stagger={0.1}>
          <RevealItem className="h-full">
            <BirthdayCard birthday={birthday} />
          </RevealItem>
          <RevealItem className="h-full">
            <AttendanceCard attendance={attendance} />
          </RevealItem>
          <RevealItem className="md:col-span-2">
            <FortuneCard zodiac={hasBirthday ? birthday.zodiac : null} fortune={fortune} />
          </RevealItem>
          <RevealItem className="md:col-span-2">
            <BirthdayAnnounceCard hasBirthday={hasBirthday} />
          </RevealItem>
          <RevealItem className="md:col-span-2">
            <TtsVoiceCard />
          </RevealItem>
          <RevealItem className="md:col-span-2">
            <GamesCard games={games} />
          </RevealItem>
        </RevealGroup>

        <PageSection title="음악 통계">
          <RevealGroup className="grid gap-4 sm:grid-cols-3">
            <RevealItem>
              <StatCard label="플레이리스트 수" value={music.playlistCount} />
            </RevealItem>
            <RevealItem>
              <StatCard label="총 신청 곡" value={music.requestedCount} />
            </RevealItem>
            <RevealItem>
              <StatCard
                label="청취 시간"
                value={formatTotalDuration(music.listenMs)}
                sub={music.listenSampled ? "(최근 500곡 기준)" : undefined}
              />
            </RevealItem>
          </RevealGroup>
          <TopTracksCard tracks={music.topTracks} />
        </PageSection>
      </div>
    </>
  );
}
