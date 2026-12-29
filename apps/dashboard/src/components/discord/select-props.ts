import { useMemo } from "react";

interface DiscordSelectBase {
	keepMissing?: boolean;
	noneLabel?: string;
	placeholder?: string;
	searchPlaceholder?: string;
	disabled?: boolean;
	className?: string;
	id?: string;
	"aria-label"?: string;
	"aria-describedby"?: string;
}

interface SingleValue {
	multiple?: false;
	value?: string;
	onChange?: (id: string) => void;
}

interface MultiValue {
	multiple: true;
	value?: string[];
	onChange?: (ids: string[]) => void;
}

type SelectValue = SingleValue | MultiValue;

export type DiscordSelectProps<Own> = Own & DiscordSelectBase & SelectValue;

/** Base UI treats an undefined value as uncontrolled, so an empty selection must stay defined. */
export function withControlledValue(props: DiscordSelectBase & SelectValue) {
	return props.multiple ? { ...props, value: props.value ?? [] } : { ...props, value: props.value ?? "" };
}

export function useSelectedIds(value: string | string[] | undefined, keepMissing: boolean): string[] {
	return useMemo(() => {
		if (!keepMissing || !value) return [];
		return Array.isArray(value) ? value : [value];
	}, [keepMissing, value]);
}
