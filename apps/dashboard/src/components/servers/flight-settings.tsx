"use client";

import { useGuildSettings } from "@/hooks/use-guild-settings";
import type { GuildSettings } from "@/types/settings";

import { SettingsPanel, useSettingsPanel } from "./settings-panel";
import { InfoBox } from "./settings-shared";
import { useFieldToggle } from "./use-field-toggle";

interface FlightForm {
	flightEnabled: boolean;
}

const toFlightForm = (settings: GuildSettings): FlightForm => ({
	flightEnabled: settings.flightEnabled,
});

function FlightSettingsPanel({ guildId }: { guildId: string }) {
	const panel = useSettingsPanel(guildId, toFlightForm, "항공편 조회 설정을 저장했어요.");
	const { saving, commitExternal, restoreExternal, form: draft, baseline } = panel;
	const { save } = useGuildSettings(guildId);
	const flightOn = draft?.flightEnabled ?? false;

	const toggle = useFieldToggle<Partial<FlightForm>>({
		key: "flight",
		label: "항공편 조회",
		onCopy: "항공편 조회를 켰어요.",
		offCopy: "항공편 조회를 껐어요.",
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
			description="채팅에 KE123, OZ 703 같은 항공편 코드가 있으면 ✈️ 반응을 달고, 누르면 운항 상태 카드를 보여줘요."
			toggle={toggle}
			enabled={flightOn}
			notice={
				<InfoBox>
					<p>메시지마다 ✈️ 반응만 달고, 실제로 누군가 ✈️ 반응을 누를 때만 운항 정보를 조회해 답장해요.</p>
				</InfoBox>
			}
		>
			{() => null}
		</SettingsPanel>
	);
}

export function FlightSettings({ guildId }: { guildId: string }) {
	return <FlightSettingsPanel key={guildId} guildId={guildId} />;
}
