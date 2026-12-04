"use client";

import { useEffect, useState } from "react";

import { NOW_PLAYING_TRACKS } from "./discord-command-animation";

const START_TRACK = 2;
const START_SECONDS = 96;

export function useDemoPlayback(active: boolean, reduceMotion: boolean) {
	const [trackIndex, setTrackIndex] = useState(START_TRACK);
	const [seconds, setSeconds] = useState(START_SECONDS);
	const [playing, setPlaying] = useState(true);
	const [liked, setLiked] = useState(false);

	const track = NOW_PLAYING_TRACKS[trackIndex];
	const duration = track.duration;

	useEffect(() => {
		if (!active || !playing || reduceMotion) return undefined;
		const timer = window.setInterval(() => setSeconds((current) => current + 1), 1000);
		return () => window.clearInterval(timer);
	}, [active, playing, reduceMotion]);

	useEffect(() => {
		if (seconds < duration) return;
		setTrackIndex((current) => (current + 1) % NOW_PLAYING_TRACKS.length);
		setSeconds(0);
	}, [seconds, duration]);

	const selectTrack = (index: number) => {
		const safe = ((index % NOW_PLAYING_TRACKS.length) + NOW_PLAYING_TRACKS.length) % NOW_PLAYING_TRACKS.length;
		setTrackIndex(safe);
		setSeconds(0);
		setPlaying(true);
	};

	return {
		track,
		trackIndex,
		duration,
		seconds,
		playing,
		liked,
		progress: Math.min(100, (seconds / duration) * 100),
		selectTrack,
		togglePlay: () => setPlaying((current) => !current),
		stop: () => {
			setPlaying(false);
			setSeconds(0);
		},
		toggleLike: () => setLiked((current) => !current),
		seekPct: (pct: number) => setSeconds(Math.round((Math.min(100, Math.max(0, pct)) / 100) * duration)),
	};
}

export type DemoPlayback = ReturnType<typeof useDemoPlayback>;
