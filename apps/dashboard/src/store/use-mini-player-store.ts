import { create } from "zustand";

interface MiniPlayerState {
	dismissedGuildId: string | null;

	dismiss: (guildId: string) => void;
	/** Forgets the dismissal once the user has been seen outside that guild's voice channel. */
	restore: (leftGuildIds: readonly string[]) => void;
}

export const useMiniPlayerStore = create<MiniPlayerState>((set, get) => ({
	dismissedGuildId: null,

	dismiss: (guildId) => set({ dismissedGuildId: guildId }),
	restore: (leftGuildIds) => {
		const { dismissedGuildId } = get();
		if (dismissedGuildId && leftGuildIds.includes(dismissedGuildId)) set({ dismissedGuildId: null });
	},
}));
