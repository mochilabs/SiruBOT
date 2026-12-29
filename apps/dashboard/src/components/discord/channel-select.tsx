"use client";

import { useMemo } from "react";

import {
	buildChannelOptions,
	CHANNEL_TYPE_GROUP,
	type ChannelOptionConfig,
} from "@/components/discord/discord-options";
import { type DiscordSelectProps, useSelectedIds, withControlledValue } from "@/components/discord/select-props";
import { SearchableSelect } from "@/components/servers/searchable-select";
import type { DiscordChannelSummary } from "@/types/discord";

export type ChannelSelectProps = DiscordSelectProps<{
	channels: DiscordChannelSummary[] | null;
	types?: readonly number[];
	groupByCategory?: boolean;
}>;

export function ChannelSelect({
	channels,
	types = CHANNEL_TYPE_GROUP.chat,
	keepMissing = true,
	groupByCategory = true,
	noneLabel,
	placeholder = "채널 선택",
	searchPlaceholder = "채널 검색...",
	disabled = false,
	...rest
}: ChannelSelectProps) {
	const selectedIds = useSelectedIds(rest.value, keepMissing);

	const options = useMemo(() => {
		const config: ChannelOptionConfig = { types, selectedIds, groupByCategory };
		if (noneLabel) config.noneLabel = noneLabel;
		return buildChannelOptions(channels, config);
	}, [channels, types, selectedIds, groupByCategory, noneLabel]);

	return (
		<SearchableSelect
			{...withControlledValue(rest)}
			searchable
			options={options}
			placeholder={placeholder}
			searchPlaceholder={searchPlaceholder}
			disabled={disabled || channels === null}
		/>
	);
}
