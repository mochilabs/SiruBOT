import { forwardDataApiGet } from "./client";

export interface TtsVoiceOption {
  id: string;
  name: string;
  backend: string;
  languages: string[];
  available: boolean;
  credit?: string;
}

/** Includes the voices this user made in Voice Lab. */
export function fetchTtsVoices(userId: string) {
  return forwardDataApiGet<{ items: TtsVoiceOption[] }>(`/v1/tts/voices?user_id=${encodeURIComponent(userId)}`);
}
