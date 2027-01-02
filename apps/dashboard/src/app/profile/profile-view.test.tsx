import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { ProfileView, type ProfileViewProps } from "./profile-view";

vi.mock("@/components/motion/reveal", () => ({
  RevealGroup: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  RevealItem: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/hooks/use-count-up", () => ({ useCountUp: ({ end }: { end: number }) => ({ value: end, ref: null }) }));
vi.mock("next-auth/react", () => ({ signOut: vi.fn() }));
vi.mock("@/hooks/use-theme-toggle", () => ({
  useThemeToggle: () => ({ mounted: true, currentTheme: "dark", toggleTheme: () => undefined }),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined }) }));
vi.mock("@/lib/swr", () => ({ useAuthedSWR: () => ({ data: { guilds: [{ id: "g1", name: "새벽 길드" }] } }) }));
vi.mock("./tts-voice-card", () => ({ TtsVoiceCard: () => null }));
vi.mock("./birthday-announce-card", () => ({ BirthdayAnnounceCard: () => null }));

const props: ProfileViewProps = {
  user: { id: "fixture", name: "검증용 프로필", image: null, isAdmin: false },
  birthday: { month: 10, day: 14, zodiac: { ko: "천칭자리", code: "07" } },
  fortune: { date: "20261014", rank: 1, content: "검증용 운세", translated: true },
  music: { playlistCount: 0, requestedCount: 0, listenMs: 0, listenSampled: false, topTracks: [] },
  games: { rps: null, guessBest: null },
  attendance: { streak: 0, checkedInToday: false, guildId: null },
};

describe("profile copy", () => {
  it("formats the compact fortune date as a readable Korean date", () => {
    const html = renderToStaticMarkup(<ProfileView {...props} />);
    expect(html).toContain("2026년 10월 14일 기준");
    expect(html).not.toContain("20261014 기준");
  });

  it("shows the attendance status without a slash command hint or backticks", () => {
    const html = renderToStaticMarkup(<ProfileView {...props} />);
    expect(html).toContain("오늘 미출석");
    expect(html).not.toContain("`/출석`");
  });

  it("names the server with the longest streak", () => {
    const html = renderToStaticMarkup(<ProfileView {...props} attendance={{ streak: 12, checkedInToday: true, guildId: "g1" }} />);
    expect(html).toContain("새벽 길드에서 가장 길게 이어 가고 있어요.");
  });

  it("shows the saved birthday with an edit button instead of a bot command hint", () => {
    const html = renderToStaticMarkup(<ProfileView {...props} />);
    expect(html).toContain("10월 14일, 천칭자리");
    expect(html).toContain("수정");
    expect(html).not.toContain("/프로필 생일 등록");
  });

  it("offers registration when no birthday is saved", () => {
    const html = renderToStaticMarkup(<ProfileView {...props} birthday={{ month: null, day: null, zodiac: null }} fortune={null} />);
    expect(html).toContain("등록");
    expect(html).toContain("생일을 등록하면 오늘의 운세를 볼 수 있어요.");
  });

  it("also formats the documented hyphenated date without leading zeroes", () => {
    const html = renderToStaticMarkup(<ProfileView {...props} fortune={{ ...props.fortune!, date: "2026-01-04" }} />);
    expect(html).toContain("2026년 1월 4일 기준");
  });

  it("formats the slash date data-api sends", () => {
    const html = renderToStaticMarkup(<ProfileView {...props} fortune={{ ...props.fortune!, date: "2026/12/06" }} />);
    expect(html).toContain("2026년 12월 6일 기준");
  });

  it("renders the user name as the h1 with the three music stat labels", () => {
    const html = renderToStaticMarkup(<ProfileView {...props} />);
    expect(html).toMatch(/<h1[^>]*>검증용 프로필<\/h1>/);
    expect(html).toContain("플레이리스트 수");
    expect(html).toContain("총 신청 곡");
    expect(html).toContain("청취 시간");
  });

  it("shows the admin link only for admins", () => {
    expect(renderToStaticMarkup(<ProfileView {...props} />)).not.toContain('href="/admin"');
    const html = renderToStaticMarkup(<ProfileView {...props} user={{ ...props.user, isAdmin: true }} />);
    expect(html).toContain('href="/admin"');
    expect(html).toContain("관리자 패널");
  });

  it("offers the account rows", () => {
    const html = renderToStaticMarkup(<ProfileView {...props} />);
    expect(html).toContain("계정");
    expect(html).toContain("로그아웃");
    expect(html).toContain("라이트 모드로 바꾸기");
  });
});
