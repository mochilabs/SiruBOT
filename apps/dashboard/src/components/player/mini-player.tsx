"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

import type { ActivePlayer } from "@/app/api/me/active-player/route";
import type { LivePlayerState } from "@/app/api/servers/[id]/live/route";
import { useToast } from "@/components/ui/toast";
import { useNow } from "@/hooks/use-now";
import { createApiFetcher, useAuthedSWR } from "@/lib/swr";
import { useMiniPlayerStore } from "@/store/use-mini-player-store";

import { interpolatedPositionMs, isPositionAdvancing } from "./live-progress-bar";
import { PlayerBar } from "./player-bar";
import { VOICE_CONTEXT_REFRESH_MS } from "./player-command";
import { useLivePlayer } from "./use-live-player";
import { useOptimisticPlayer } from "./use-optimistic-player";
import { useVoiceContext } from "./voice-context";

/** 이 막대는 같은 음성 채널에 있을 때만 떠서, 채널에 들어오라는 안내는 맞지 않아요. */
const DJ_ONLY_HINT = "DJ 역할이 있거나 혼자 들을 때 제어할 수 있어요.";
const DISCOVERY_INTERVAL_MS = 60_000;
const HIDDEN_PATH = /^\/(player|login|verify|invite|embeds|error)(\/|$)/;
// 저장 막대, 온보딩 막대, 오류 화면과는 자리를 다투지 않아요.
const MINI_CLASS =
	"md:left-auto md:right-4 md:mx-0 md:w-md md:max-w-none [body:has([data-slot=settings-save-island])_&]:hidden [body:has([data-slot=onboarding-action-bar])_&]:hidden [body:has([data-slot=status-page])_&]:hidden";

const activeFetcher = createApiFetcher<ActivePlayer>("재생 중인 서버를 확인하지 못했어요.");

function MiniPlayerControls({
	guildId,
	state,
	receivedAt,
	unavailable,
	controlBlocked,
}: {
	guildId: string;
	state: LivePlayerState;
	receivedAt: number;
	unavailable: boolean;
	controlBlocked: boolean;
}) {
	const toast = useToast();
	const dismiss = useMiniPlayerStore((store) => store.dismiss);
	const { displayedPaused, slow, togglePause, runOneShot } = useOptimisticPlayer(guildId, state, (message) => toast.error(message));
	const now = useNow(1000, isPositionAdvancing(state) && !unavailable);

	return (
		<PlayerBar
			artworkUrl={state.artworkUrl}
			title={state.trackTitle}
			artist={state.trackAuthor}
			href={`/player/${guildId}`}
			paused={displayedPaused}
			onTogglePause={togglePause}
			onSkip={() => runOneShot("skip", "명령을 전달하지 못했어요.")}
			skipLoading={slow.has("skip")}
			disabled={unavailable || controlBlocked}
			notice={controlBlocked ? DJ_ONLY_HINT : unavailable ? "연결을 확인하고 있어요." : null}
			progress={!state.isStream && state.durationMs > 0 ? interpolatedPositionMs(state, receivedAt, unavailable ? receivedAt : now) / state.durationMs : null}
			onClose={() => dismiss(guildId)}
			className={MINI_CLASS}
		/>
	);
}

function MiniPlayerSession({ guildId, onEnded }: { guildId: string; onEnded: () => void }) {
	// 탭이 숨겨진 동안 재생을 못 보니 SSE도 같이 멈추고, 돌아오면 다시 이어요.
	const [tabVisible, setTabVisible] = useState(() => document.visibilityState === "visible");
	useEffect(() => {
		const update = () => setTabVisible(document.visibilityState === "visible");
		document.addEventListener("visibilitychange", update);
		return () => document.removeEventListener("visibilitychange", update);
	}, []);
	const { data, player, receivedAt, unavailable } = useLivePlayer(guildId, tabVisible);
	const { data: voiceData } = useVoiceContext(guildId, { refreshInterval: VOICE_CONTEXT_REFRESH_MS });
	const voice = voiceData?.voice;
	const left = voice?.sharesBotVoice === false || voice?.inVoice === false;
	// 일시정지에도 바는 남아요. 멈춘 세션은 트랙이 없어 숨겨요.
	const track = player?.trackTitle && (player.playing || player.paused) ? player : null;

	const over = left || (Boolean(data) && !track);
	useEffect(() => {
		if (over) onEnded();
	}, [over, onEnded]);

	if (!track || left) return null;
	return <MiniPlayerControls guildId={guildId} state={track} receivedAt={receivedAt} unavailable={unavailable} controlBlocked={voice ? !voice.canControl : false} />;
}

export function MiniPlayer() {
	const pathname = usePathname() ?? "";
	const hidden = HIDDEN_PATH.test(pathname);
	const dismissedGuildId = useMiniPlayerStore((state) => state.dismissedGuildId);
	const restore = useMiniPlayerStore((state) => state.restore);
	const { data, mutate } = useAuthedSWR<ActivePlayer>(hidden ? null : "/api/me/active-player", null, {
		fetcher: activeFetcher,
		config: { refreshInterval: DISCOVERY_INTERVAL_MS, revalidateOnFocus: true, shouldRetryOnError: false },
	});

	useEffect(() => {
		if (data) restore(data.leftGuildIds);
	}, [data, restore]);

	const guildId = hidden ? null : data?.guildId;
	if (!guildId || guildId === dismissedGuildId) return null;

	return (
		<>
			{/* 막대에 가린 만큼 페이지 끝을 더 스크롤할 수 있게 해요. */}
			<div aria-hidden className="h-(--player-bar-h,0px)" />
			<MiniPlayerSession key={guildId} guildId={guildId} onEnded={mutate} />
		</>
	);
}
