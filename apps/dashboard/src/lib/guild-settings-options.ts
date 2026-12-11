import type { AiMode, ChatToolMode, GuildSettings } from "@/types/settings";

export const REPEAT_MODE_LABELS: Record<GuildSettings["repeat"], string> = {
	off: "반복 없음",
	track: "한 곡 반복",
	queue: "전체 반복",
};

export const REPEAT_MODE_ITEMS: ReadonlyArray<{ value: GuildSettings["repeat"]; label: string }> = [
	{ value: "off", label: REPEAT_MODE_LABELS.off },
	{ value: "track", label: REPEAT_MODE_LABELS.track },
	{ value: "queue", label: REPEAT_MODE_LABELS.queue },
];

export const CHAT_MODE_ITEMS: ReadonlyArray<{ value: ChatToolMode; label: string }> = [
	{ value: "all", label: "모든 채널" },
	{ value: "channels", label: "지정 채널만" },
	{ value: "off", label: "끄기" },
];

export const AI_MODE_ITEMS: ReadonlyArray<{ value: AiMode; label: string }> = CHAT_MODE_ITEMS;

export const TTS_ANNOUNCE_ITEMS: ReadonlyArray<{
	value: GuildSettings["ttsAnnounceMode"];
	label: string;
	hint: string;
}> = [
	{ value: "sequential", label: "순서대로", hint: "안내가 끝나야 다음 안내가 시작돼요." },
	{ value: "parallel", label: "겹쳐서", hint: "여러 안내를 동시에 재생해요." },
	{ value: "interrupt", label: "최신 안내만", hint: "새 안내가 오면 대기 중인 안내를 버리고 최신 것만 읽어요." },
];

export interface AdminGuildDetail extends GuildSettings {
	id: string;
	aiMode: AiMode;
	ttsMode: ChatToolMode;
	customCommandPrefix: string;
	counts: {
		customCommands: number;
		assets: number;
		tickets: number;
		history: number;
		chatHistoryChannels: number;
		socialSubscriptions: number;
	};
	createdAt: string;
	updatedAt: string;
}
