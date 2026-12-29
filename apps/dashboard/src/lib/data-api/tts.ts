import { forwardDataApiGet } from "./client";

export interface TtsVoiceOption {
  id: string;
  name: string;
  backend: string;
  languages: string[];
  available: boolean;
  credit?: string;
}

export function fetchTtsVoices() {
  return forwardDataApiGet<{ items: TtsVoiceOption[] }>("/v1/tts/voices");
}
