"use client";

import { buildRoleOptions } from "@/components/discord/discord-options";
import { type DiscordSelectProps, useSelectedIds, withControlledValue } from "@/components/discord/select-props";
import { SearchableSelect } from "@/components/servers/searchable-select";
import type { DiscordRoleSummary } from "@/types/discord";

export type RoleSelectProps = DiscordSelectProps<{
	roles: DiscordRoleSummary[] | null;
}>;

export function RoleSelect({
	roles,
	keepMissing = true,
	noneLabel,
	placeholder = "역할 선택",
	searchPlaceholder = "역할 검색...",
	disabled = false,
	...rest
}: RoleSelectProps) {
	const selectedIds = useSelectedIds(rest.value, keepMissing);
	const options = buildRoleOptions(roles, noneLabel ? { noneLabel, selectedIds } : { selectedIds });

	return (
		<SearchableSelect
			{...withControlledValue(rest)}
			searchable
			options={options}
			placeholder={placeholder}
			searchPlaceholder={searchPlaceholder}
			disabled={disabled || roles === null}
		/>
	);
}
