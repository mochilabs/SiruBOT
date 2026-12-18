"use client";

import { useGuildSettings } from "@/hooks/use-guild-settings";
import type { GuildSettings } from "@/types/settings";

import { SettingsPanel, useSettingsPanel } from "./settings-panel";
import { useFieldToggle } from "./use-field-toggle";

interface FlightForm {
	flightEnabled: boolean;
}

const toFlightForm = (settings: GuildSettings): FlightForm => ({
	flightEnabled: settings.flightEnabled,
});

function FlightSettingsPanel({ guildId }: { guildId: string }) {
	const panel = useSettingsPanel(guildId, toFlightForm, "항공편 조회 설정 저장됨");
	const { saving, commitExternal, restoreExternal, form: draft, baseline } = panel;
	const { save } = useGuildSettings(guildId);
	const flightOn = draft?.flightEnabled ?? false;

	const toggle = useFieldToggle<Partial<FlightForm>>({
		key: "flight",
		label: "항공편 조회",
		onCopy: "항공편 조회 켜짐",
		offCopy: "항공편 조회 꺼짐",
		checked: flightOn,
		locked: saving,
		current: { flightEnabled: flightOn },
		baseline: { flightEnabled: baseline?.flightEnabled ?? flightOn },
		fields: (next) => ({ flightEnabled: next }),
		commit: commitExternal,
		restore: restoreExternal,
		save,
	});

	return (
		<SettingsPanel
			panel={panel}
			title="항공편 조회"
			description="항공편 코드(예: KE123) 감지 시 ✈️ 반응 추가, 클릭 시 운항 상태 표시"
			toggle={toggle}
			enabled={flightOn}
		>
			{() => null}
		</SettingsPanel>
	);
}

export function FlightSettings({ guildId }: { guildId: string }) {
	return <FlightSettingsPanel key={guildId} guildId={guildId} />;
}
