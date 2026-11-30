import { create } from "zustand";

interface NavPendingState {
	pendingHref: string | null;
	pillHref: string | null;
	setPending: (href: string, pending: boolean) => void;
	setPill: (href: string | null) => void;
}

export const useNavPendingStore = create<NavPendingState>((set) => ({
	pendingHref: null,
	pillHref: null,
	setPending: (href, pending) =>
		set((state) => {
			if (pending) return { pendingHref: href };
			return state.pendingHref === href ? { pendingHref: null } : state;
		}),
	setPill: (href) => set((state) => (state.pillHref === href ? state : { pillHref: href })),
}));
