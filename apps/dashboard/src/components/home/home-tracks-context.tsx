"use client";

import { createContext, type ReactNode, useContext } from "react";

import { FALLBACK_TRACKS, type PreviewTrack } from "@/components/home/previews/tracks";

const HomeTracksContext = createContext<PreviewTrack[]>(FALLBACK_TRACKS);

export function HomeTracksProvider({ tracks, children }: { tracks: PreviewTrack[]; children: ReactNode }) {
	return <HomeTracksContext.Provider value={tracks}>{children}</HomeTracksContext.Provider>;
}

export const useHomeTracks = () => useContext(HomeTracksContext);
