import { getConfig } from '../../lib/config.ts';
import type { TtsConfig } from './application/ttsService.ts';

export function getTtsConfig(): TtsConfig | null {
	const { url } = getConfig().tts;
	return url ? { url } : null;
}
