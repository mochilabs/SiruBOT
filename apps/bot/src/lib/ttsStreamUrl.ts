const TTS_STREAM_TOKEN = /\/tts\/stream\/[0-9a-f]{16,}/gi;

export const REDACTED_TTS_STREAM_PATH = '/tts/stream/[redacted]';

export function redactTtsStreamUrls(text: string): string {
	return text.replace(TTS_STREAM_TOKEN, REDACTED_TTS_STREAM_PATH);
}
