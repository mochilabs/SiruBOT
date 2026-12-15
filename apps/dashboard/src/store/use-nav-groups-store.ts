import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

interface NavGroupsState {
	openGroups: readonly string[];
	openGroup: (group: string) => void;
	toggleGroup: (group: string) => void;
}

export const useNavGroupsStore = create<NavGroupsState>()(
	persist(
		(set) => ({
			openGroups: [],
			openGroup: (group) =>
				set((state) => (state.openGroups.includes(group) ? state : { openGroups: [...state.openGroups, group] })),
			toggleGroup: (group) =>
				set((state) => ({
					openGroups: state.openGroups.includes(group)
						? state.openGroups.filter((open) => open !== group)
						: [...state.openGroups, group],
				})),
		}),
		{
			name: "siru:server-nav-groups",
			storage: createJSONStorage(() => localStorage),
			partialize: (state) => ({ openGroups: state.openGroups }),
		},
	),
);
