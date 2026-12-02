export interface ServiceLogger {
	info(msg: string): void;
	warn(msg: string): void;
	error(msg: string): void;
	debug(msg: string): void;
}

export type { DailyHoroscope, HoroscopeData } from '@sirubot/utils/dataApiContract';
export type { DeliveryCarrier, DeliveryProgress, DeliveryTrackResult } from '@sirubot/utils/delivery';
export type { AirQualityInfo, DailyForecastDay, WeatherResult, WeatherScope } from '@sirubot/utils/weather';
