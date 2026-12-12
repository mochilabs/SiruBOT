"use client";

import { RevealGroup, RevealItem } from "@/components/motion/reveal";
import type {
  ProfileAttendance,
  ProfileBirthday,
  ProfileGamesStats,
  ProfileHoroscope,
  ProfileMusicStats,
} from "@/lib/profile-stats";

import { AccountSection } from "./account-section";
import { AttendanceCard } from "./attendance-card";
import { BirthdayAnnounceCard } from "./birthday-announce-card";
import { BirthdayCard } from "./birthday-card";
import { FortuneCard } from "./fortune-card";
import { GamesCard } from "./games-card";
import { ProfileHeader } from "./profile-header";
import { TopTracksCard } from "./top-tracks-card";
import { TtsVoiceCard } from "./tts-voice-card";

export interface ProfileViewProps {
  user: { id: string; name: string; image: string | null; isAdmin: boolean };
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
      <ProfileHeader user={user} music={music} />

      <RevealGroup className="grid grid-cols-1 gap-6 expanded:grid-cols-2" stagger={0.1}>
        <RevealItem className="h-full">
          <BirthdayCard birthday={birthday} />
        </RevealItem>
        <RevealItem className="h-full">
          <AttendanceCard attendance={attendance} />
        </RevealItem>
        <RevealItem className="h-full">
          <FortuneCard zodiac={hasBirthday ? birthday.zodiac : null} fortune={fortune} />
        </RevealItem>
        <RevealItem className="h-full">
          <GamesCard games={games} />
        </RevealItem>
        <RevealItem className="expanded:col-span-2">
          <BirthdayAnnounceCard hasBirthday={hasBirthday} />
        </RevealItem>
        <RevealItem className="expanded:col-span-2">
          <TtsVoiceCard />
        </RevealItem>
        <RevealItem className="expanded:col-span-2">
          <TopTracksCard tracks={music.topTracks} />
        </RevealItem>
      </RevealGroup>

      <AccountSection isAdmin={user.isAdmin} />
    </>
  );
}
