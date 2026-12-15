import { describe, expect, it } from "vitest";

import type { ServerSummary } from "@/lib/server-summary-schema";

import { type FeatureKey, featureStatusLine, type FeatureStatusLookups, type StatusLine } from "./feature-status";

const CH_GENERAL = "100000000000000001";
const CH_VOICE = "100000000000000002";
const CH_WELCOME = "100000000000000003";
const CH_TICKET = "100000000000000004";
const CH_STARBOARD = "100000000000000005";
const CH_MARKER = "100000000000000006";
const CH_BIRTHDAY = "100000000000000007";
const CH_COUNTING = "100000000000000008";
const CH_DELETED = "999999999999999999";

const CHANNELS: FeatureStatusLookups = {
	channels: [
		{ id: CH_GENERAL, name: "일반" },
		{ id: CH_VOICE, name: "라운지" },
		{ id: CH_WELCOME, name: "환영" },
		{ id: CH_TICKET, name: "문의" },
		{ id: CH_STARBOARD, name: "명예의-전당" },
		{ id: CH_MARKER, name: "임시방-만들기" },
		{ id: CH_BIRTHDAY, name: "생일" },
		{ id: CH_COUNTING, name: "숫자세기" },
	],
};

function makeSummary(overrides: Partial<ServerSummary["features"]> = {}): ServerSummary {
	return {
		disabledModules: [],
		features: {
			channels: { panelChannelId: CH_GENERAL, voiceChannelId: CH_VOICE, hasDjRole: false },
			social: { total: 3, needsAttention: 0 },
			profile: { themePreset: "pink" },
			assets: { count: 3 },
			music: { volume: 10, repeat: "off", related: false },
			welcome: { enabled: true, channelId: CH_WELCOME, useImage: true },
			goodbye: { enabled: false, channelId: null, useImage: false },
			birthday: { enabled: true, channelId: CH_BIRTHDAY, sendTime: "09:00" },
			rolePanels: { count: 2 },
			ticket: { enabled: true, panelChannelId: CH_TICKET, posted: true, openCount: 3 },
			starboard: { channelId: CH_STARBOARD, emoji: "⭐", threshold: 5 },
			jtc: { enabled: true, markerChannelId: CH_MARKER },
			counting: { enabled: true, channelId: CH_COUNTING },
			customCommands: { count: 2 },
			scheduledMessages: { active: 1 },
			giveaways: { running: 1 },
			ai: { enabled: false, enabledChannelCount: 2, disabledChannelCount: 0 },
			emojiEnlarge: { enabled: true, enabledChannelCount: 0, disabledChannelCount: 0 },
			quote: { enabled: false, enabledChannelCount: 0, disabledChannelCount: 0 },
			commandChannels: { music: { enabled: true, enabledChannelCount: 0, disabledChannelCount: 0 }, other: { enabled: true, enabledChannelCount: 0, disabledChannelCount: 0 } },
			embedFix: { enabled: true, enabledChannelCount: 0, disabledChannelCount: 0, siteCount: 7 },
			flight: { enabled: false, enabledChannelCount: 0, disabledChannelCount: 0 },
			...overrides,
		},
	};
}

interface Case {
	name: string;
	key: FeatureKey;
	summary: ServerSummary | null;
	lookups?: FeatureStatusLookups;
	expected: StatusLine;
}

const CASES: readonly Case[] = [
	{
		name: "channels: 텍스트+음성 채널 지정",
		key: "channels",
		summary: makeSummary(),
		lookups: CHANNELS,
		expected: { text: "패널 #일반, 기본 음성 #라운지", tone: "default" },
	},
	{
		name: "channels: 채팅 입력 재생 + DJ 역할 포함",
		key: "channels",
		summary: makeSummary({ channels: { panelChannelId: CH_GENERAL, voiceChannelId: CH_VOICE, hasDjRole: true } }),
		lookups: CHANNELS,
		expected: { text: "패널 #일반, 기본 음성 #라운지, DJ 역할 있음", tone: "default" },
	},
	{
		name: "channels: 모두 미설정",
		key: "channels",
		summary: makeSummary({ channels: { panelChannelId: null, voiceChannelId: null, hasDjRole: false } }),
		lookups: CHANNELS,
		expected: { text: "패널 없음, 기본 음성 없음", tone: "muted" },
	},
	{
		name: "command-channels: 모두 기본값이면 흐리게",
		key: "command-channels",
		summary: makeSummary(),
		expected: { text: "모든 채널에서 사용", tone: "muted" },
	},
	{
		name: "command-channels: 음악만 한 채널로 제한",
		key: "command-channels",
		summary: makeSummary({
			commandChannels: {
				music: { enabled: false, enabledChannelCount: 1, disabledChannelCount: 0 },
				other: { enabled: true, enabledChannelCount: 0, disabledChannelCount: 2 },
			},
		}),
		expected: { text: "음악 채널 1개, 그 외 모든 채널, 2개 제외", tone: "default" },
	},
	{
		name: "social: 정상 알림 N개",
		key: "social",
		summary: makeSummary({ social: { total: 2, needsAttention: 0 } }),
		expected: { text: "알림 2개", tone: "default" },
	},
	{
		name: "social: 확인 필요 포함",
		key: "social",
		summary: makeSummary({ social: { total: 3, needsAttention: 1 } }),
		expected: { text: "알림 3개, 1개 확인 필요", tone: "warning" },
	},
	{
		name: "social: 알림 없음",
		key: "social",
		summary: makeSummary({ social: { total: 0, needsAttention: 0 } }),
		expected: { text: "등록된 알림 없음", tone: "muted" },
	},
	{
		name: "profile: 테마 라벨",
		key: "profile",
		summary: makeSummary({ profile: { themePreset: "blue" } }),
		expected: { text: "테마 파랑", tone: "default" },
	},
	{
		name: "assets: 이미지 있음",
		key: "assets",
		summary: makeSummary({ assets: { count: 4 } }),
		expected: { text: "이미지 4개", tone: "default" },
	},
	{
		name: "assets: 이미지 없음",
		key: "assets",
		summary: makeSummary({ assets: { count: 0 } }),
		expected: { text: "이미지 없음", tone: "muted" },
	},
	{
		name: "music: 반복 없음 + 관련곡 끔",
		key: "music",
		summary: makeSummary({ music: { volume: 10, repeat: "off", related: false } }),
		expected: { text: "볼륨 10%, 반복 없음, 관련곡 끔", tone: "default" },
	},
	{
		name: "music: 한 곡 반복 + 관련곡 켬",
		key: "music",
		summary: makeSummary({ music: { volume: 65, repeat: "track", related: true } }),
		expected: { text: "볼륨 65%, 한 곡 반복, 관련곡 켬", tone: "default" },
	},
	{
		name: "music: 전체 반복",
		key: "music",
		summary: makeSummary({ music: { volume: 50, repeat: "queue", related: false } }),
		expected: { text: "볼륨 50%, 전체 반복, 관련곡 끔", tone: "default" },
	},
	{
		name: "stats: 고정 문구 (요약 null이어도 유지)",
		key: "stats",
		summary: null,
		expected: { text: "재생 기록과 순위", tone: "default" },
	},
	{
		name: "open-player: 고정 문구 (요약 null이어도 유지)",
		key: "open-player",
		summary: null,
		expected: { text: "웹에서 재생과 대기열 조작", tone: "default" },
	},
	{
		name: "welcome: 켜짐 + 카드 이미지",
		key: "welcome",
		summary: makeSummary({ welcome: { enabled: true, channelId: CH_WELCOME, useImage: true } }),
		lookups: CHANNELS,
		expected: { text: "#환영, 카드 이미지", tone: "default" },
	},
	{
		name: "welcome: 켜짐 + 문구만",
		key: "welcome",
		summary: makeSummary({ welcome: { enabled: true, channelId: CH_WELCOME, useImage: false } }),
		lookups: CHANNELS,
		expected: { text: "#환영", tone: "default" },
	},
	{
		name: "welcome: 켜짐 + 채널 없음 경고",
		key: "welcome",
		summary: makeSummary({ welcome: { enabled: true, channelId: null, useImage: false } }),
		lookups: CHANNELS,
		expected: { text: "채널을 골라 주세요", tone: "warning" },
	},
	{
		name: "goodbye: 꺼짐",
		key: "goodbye",
		summary: makeSummary({ goodbye: { enabled: false, channelId: CH_WELCOME, useImage: true } }),
		lookups: CHANNELS,
		expected: { text: "꺼짐", tone: "muted" },
	},
	{
		name: "role-panels: 패널 있음",
		key: "role-panels",
		summary: makeSummary({ rolePanels: { count: 2 } }),
		expected: { text: "패널 2개", tone: "default" },
	},
	{
		name: "role-panels: 패널 없음",
		key: "role-panels",
		summary: makeSummary({ rolePanels: { count: 0 } }),
		expected: { text: "아직 없어요", tone: "muted" },
	},
	{
		name: "ticket: 켜짐 + 패널 게시됨",
		key: "ticket",
		summary: makeSummary({ ticket: { enabled: true, panelChannelId: CH_TICKET, posted: true, openCount: 3 } }),
		lookups: CHANNELS,
		expected: { text: "열린 티켓 3개, 패널 #문의", tone: "default" },
	},
	{
		name: "ticket: 켜짐 + 패널 미게시",
		key: "ticket",
		summary: makeSummary({ ticket: { enabled: true, panelChannelId: CH_TICKET, posted: false, openCount: 0 } }),
		lookups: CHANNELS,
		expected: { text: "열린 티켓 0개, 패널 미게시", tone: "default" },
	},
	{
		name: "ticket: 꺼짐",
		key: "ticket",
		summary: makeSummary({ ticket: { enabled: false, panelChannelId: CH_TICKET, posted: true, openCount: 1 } }),
		lookups: CHANNELS,
		expected: { text: "꺼짐", tone: "muted" },
	},
	{
		name: "starboard: 켜짐",
		key: "starboard",
		summary: makeSummary({ starboard: { channelId: CH_STARBOARD, emoji: "⭐", threshold: 5 } }),
		lookups: CHANNELS,
		expected: { text: "#명예의-전당, ⭐ 5개", tone: "default" },
	},
	{
		name: "starboard: 꺼짐(채널 null)",
		key: "starboard",
		summary: makeSummary({ starboard: { channelId: null, emoji: "⭐", threshold: 3 } }),
		lookups: CHANNELS,
		expected: { text: "꺼짐", tone: "muted" },
	},
	{
		name: "jtc: 켜짐 + 마커 있음",
		key: "jtc",
		summary: makeSummary({ jtc: { enabled: true, markerChannelId: CH_MARKER } }),
		lookups: CHANNELS,
		expected: { text: "마커 #임시방-만들기", tone: "default" },
	},
	{
		name: "jtc: 켜짐 + 마커 없음 경고",
		key: "jtc",
		summary: makeSummary({ jtc: { enabled: true, markerChannelId: null } }),
		lookups: CHANNELS,
		expected: { text: "마커 채널을 만들어 주세요", tone: "warning" },
	},
	{
		name: "jtc: 꺼짐",
		key: "jtc",
		summary: makeSummary({ jtc: { enabled: false, markerChannelId: CH_MARKER } }),
		lookups: CHANNELS,
		expected: { text: "꺼짐", tone: "muted" },
	},
	{
		name: "birthday: 켜짐",
		key: "birthday",
		summary: makeSummary({ birthday: { enabled: true, channelId: CH_BIRTHDAY, sendTime: "09:00" } }),
		lookups: CHANNELS,
		expected: { text: "#생일, 매일 09:00", tone: "default" },
	},
	{
		name: "birthday: 켜짐 + 채널 없음 경고",
		key: "birthday",
		summary: makeSummary({ birthday: { enabled: true, channelId: null, sendTime: "09:00" } }),
		lookups: CHANNELS,
		expected: { text: "채널을 골라 주세요", tone: "warning" },
	},
	{
		name: "birthday: 꺼짐",
		key: "birthday",
		summary: makeSummary({ birthday: { enabled: false, channelId: CH_BIRTHDAY, sendTime: "09:00" } }),
		lookups: CHANNELS,
		expected: { text: "꺼짐", tone: "muted" },
	},
	{
		name: "counting: 켜짐",
		key: "counting",
		summary: makeSummary({ counting: { enabled: true, channelId: CH_COUNTING } }),
		lookups: CHANNELS,
		expected: { text: "#숫자세기", tone: "default" },
	},
	{
		name: "counting: 켜짐 + 채널 없음 경고",
		key: "counting",
		summary: makeSummary({ counting: { enabled: true, channelId: null } }),
		lookups: CHANNELS,
		expected: { text: "채널을 골라 주세요", tone: "warning" },
	},
	{
		name: "counting: 꺼짐",
		key: "counting",
		summary: makeSummary({ counting: { enabled: false, channelId: CH_COUNTING } }),
		lookups: CHANNELS,
		expected: { text: "꺼짐", tone: "muted" },
	},
	{
		name: "custom-commands: 있음 / 없음",
		key: "custom-commands",
		summary: makeSummary({ customCommands: { count: 5 } }),
		expected: { text: "명령어 5개", tone: "default" },
	},
	{
		name: "custom-commands: 없음",
		key: "custom-commands",
		summary: makeSummary({ customCommands: { count: 0 } }),
		expected: { text: "아직 없어요", tone: "muted" },
	},
	{
		name: "scheduled-messages: 있음",
		key: "scheduled-messages",
		summary: makeSummary({ scheduledMessages: { active: 2 } }),
		expected: { text: "예약 2개", tone: "default" },
	},
	{
		name: "scheduled-messages: 없음",
		key: "scheduled-messages",
		summary: makeSummary({ scheduledMessages: { active: 0 } }),
		expected: { text: "예약 없음", tone: "muted" },
	},
	{
		name: "giveaways: 진행 중 있음",
		key: "giveaways",
		summary: makeSummary({ giveaways: { running: 2 } }),
		expected: { text: "진행 중 2개", tone: "default" },
	},
	{
		name: "giveaways: 진행 중 없음",
		key: "giveaways",
		summary: makeSummary({ giveaways: { running: 0 } }),
		expected: { text: "진행 중인 나눔 없음", tone: "muted" },
	},
	{
		name: "ai: 모든 채널",
		key: "ai",
		summary: makeSummary({ ai: { enabled: true, enabledChannelCount: 0, disabledChannelCount: 0 } }),
		expected: { text: "모든 채널", tone: "default" },
	},
	{
		name: "ai: 특정 채널 N개",
		key: "ai",
		summary: makeSummary({ ai: { enabled: false, enabledChannelCount: 2, disabledChannelCount: 0 } }),
		expected: { text: "채널 2개", tone: "default" },
	},
	{
		name: "ai: 기본 켜짐 + 끈 채널 N개",
		key: "ai",
		summary: makeSummary({ ai: { enabled: true, enabledChannelCount: 0, disabledChannelCount: 3 } }),
		expected: { text: "모든 채널, 3개 제외", tone: "default" },
	},
	{
		name: "ai: 꺼짐",
		key: "ai",
		summary: makeSummary({ ai: { enabled: false, enabledChannelCount: 0, disabledChannelCount: 0 } }),
		expected: { text: "꺼짐", tone: "muted" },
	},
	{
		name: "chat-tools: 여러 기능 켜짐",
		key: "chat-tools",
		summary: makeSummary({
			emojiEnlarge: { enabled: true, enabledChannelCount: 0, disabledChannelCount: 0 },
			quote: { enabled: false, enabledChannelCount: 0, disabledChannelCount: 0 },
			embedFix: { enabled: true, enabledChannelCount: 0, disabledChannelCount: 0, siteCount: 7 },
			flight: { enabled: false, enabledChannelCount: 1, disabledChannelCount: 0 },
		}),
		expected: { text: "이모지 확대, 항공편 조회, 임베드 복구", tone: "default" },
	},
	{
		name: "chat-tools: 임베드 복구 사이트 0개 경고",
		key: "chat-tools",
		summary: makeSummary({
			emojiEnlarge: { enabled: false, enabledChannelCount: 0, disabledChannelCount: 0 },
			quote: { enabled: false, enabledChannelCount: 0, disabledChannelCount: 0 },
			embedFix: { enabled: true, enabledChannelCount: 0, disabledChannelCount: 0, siteCount: 0 },
			flight: { enabled: false, enabledChannelCount: 0, disabledChannelCount: 0 },
		}),
		expected: { text: "임베드 복구 사이트를 골라 주세요", tone: "warning" },
	},
	{
		name: "chat-tools: 모두 꺼짐",
		key: "chat-tools",
		summary: makeSummary({
			emojiEnlarge: { enabled: false, enabledChannelCount: 0, disabledChannelCount: 0 },
			quote: { enabled: false, enabledChannelCount: 0, disabledChannelCount: 0 },
			embedFix: { enabled: false, enabledChannelCount: 0, disabledChannelCount: 0, siteCount: 7 },
			flight: { enabled: false, enabledChannelCount: 0, disabledChannelCount: 0 },
		}),
		expected: { text: "꺼짐", tone: "muted" },
	},
	{
		name: "채널 목록 없음(봇 미응답) -> 채널 지정됨",
		key: "counting",
		summary: makeSummary({ counting: { enabled: true, channelId: CH_COUNTING } }),
		lookups: { channels: null },
		expected: { text: "채널 지정됨", tone: "default" },
	},
	{
		name: "채널 목록에 없는 ID -> 삭제된 채널",
		key: "counting",
		summary: makeSummary({ counting: { enabled: true, channelId: CH_DELETED } }),
		lookups: CHANNELS,
		expected: { text: "삭제된 채널", tone: "default" },
	},
	{
		name: "항목이 null이면 불러오지 못했어요",
		key: "social",
		summary: makeSummary({ social: null }),
		expected: { text: "상태를 불러오지 못했어요", tone: "warning" },
	},
	{
		name: "전체 요약이 null이면 불러오지 못했어요",
		key: "ticket",
		summary: null,
		expected: { text: "상태를 불러오지 못했어요", tone: "warning" },
	},
];

describe("featureStatusLine", () => {
	it.each(CASES)("$name", ({ key, summary, lookups, expected }) => {
		expect(featureStatusLine(key, summary, lookups)).toEqual(expected);
	});
});
