import { create } from "zustand";

interface MiniPlayerState {
	guildId: string | null;
	dismissedFor: string | null;

	setGuildId: (guildId: string) => void;
	dismiss: () => void;
}

export const useMiniPlayerStore = create<MiniPlayerState>((set, get) => ({
	guildId: null,
	dismissedFor: null,

	setGuildId: (guildId) => set({ guildId, dismissedFor: get().dismissedFor === guildId ? guildId : null }),
	dismiss: () => set({ dismissedFor: get().guildId }),
}));
