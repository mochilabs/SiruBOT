const CHOICE_NAME_MAX = 100;
export const CHOICE_LIMIT = 25;

export function clipChoiceName(name: string): string {
	return name.length > CHOICE_NAME_MAX ? `${name.slice(0, CHOICE_NAME_MAX - 1)}…` : name;
}
