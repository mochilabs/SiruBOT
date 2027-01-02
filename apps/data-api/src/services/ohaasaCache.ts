export function ohaasaCacheKey(date: string): string {
	return `ohaasa:ko:${date.replace(/\//g, '')}`;
}
