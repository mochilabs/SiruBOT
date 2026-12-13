"use client";

import { type ReactNode } from "react";

import { useSettingsForm } from "@/hooks/use-guild-settings";
import type { ApiError } from "@/lib/api-error";
import { notifyApiError, notifySaved } from "@/lib/notify";
import type { GuildSettings } from "@/types/settings";

import { FeaturePage } from "./feature-page";
import type { InstantToggleBinding } from "./instant-switch";

export function useSettingsPanel<T extends Partial<GuildSettings>>(guildId: string, map: (settings: GuildSettings) => T, savedMessage: string, savedHint?: string | null) {
	const state = useSettingsForm(guildId, map);
	const { submit } = state;

	const handleSave = async (): Promise<boolean> => {
		try {
			await submit();
			if (savedHint === undefined) notifySaved(savedMessage);
			else notifySaved(savedMessage, savedHint);
			return true;
		} catch (err) {
			notifyApiError(err, "저장에 실패했어요.");
			return false;
		}
	};

	return { ...state, handleSave };
}

export interface SettingsPanelState<T> {
	form: T | null;
	isLoading: boolean;
	error: ApiError | null | undefined;
	dirty: boolean;
	saving: boolean;
	handleSave: () => boolean | void | Promise<boolean | void>;
	reload: () => void;
}

interface SettingsPanelProps<T> {
	panel: SettingsPanelState<T>;
	title: string;
	description: string;
	action?: ReactNode;
	notice?: ReactNode;
	toggle?: InstantToggleBinding;
	toggleLabel?: string;
	toggleState?: string;
	enabled?: boolean;
	offNotice?: ReactNode;
	blockedReason?: string;
	children: (form: T) => ReactNode;
}

export function SettingsPanel<T>({ panel, title, description, action, notice, toggle, toggleLabel, toggleState, enabled, offNotice, blockedReason, children }: SettingsPanelProps<T>) {
	const { form, isLoading, error, dirty, saving, handleSave, reload } = panel;

	return (
		<FeaturePage
			header={{ title, description, action, toggle, toggleLabel, toggleState }}
			enabled={enabled}
			offNotice={offNotice}
			loading={isLoading || (!form && !error)}
			error={error}
			onRetry={reload}
			saveBar={{ dirty, saving, onSave: handleSave, blockedReason }}
		>
			{form && (
				<>
					<div>{children(form)}</div>
					{notice}
				</>
			)}
		</FeaturePage>
	);
}
