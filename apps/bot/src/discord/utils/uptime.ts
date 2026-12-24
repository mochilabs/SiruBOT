/** 큰 단위부터 두 개까지만 써요. (3일 4시간, 4시간 12분, 5분) */
export function formatDayHourMinute(secondsValue: number): string {
	const minutes = Math.floor(secondsValue / 60);
	const parts = [
		{ value: Math.floor(minutes / 1440), unit: '일' },
		{ value: Math.floor(minutes / 60) % 24, unit: '시간' },
		{ value: minutes % 60, unit: '분' }
	];
	const first = parts.findIndex(({ value }) => value > 0);
	if (first < 0) return '1분 미만';
	return parts
		.slice(first, first + 2)
		.filter(({ value }) => value > 0)
		.map(({ value, unit }) => `${value}${unit}`)
		.join(' ');
}
