import { forwardDataApiGet } from "./client";

export interface TtsVoiceOption {
  id: string;
  name: string;
  backend: string;
  languages: string[];
  kind: "preset" | "clone";
  available: boolean;
  credit?: string;
}

export function fetchTtsVoices(lang?: string, userId?: string) {
  const params = new URLSearchParams();
  if (lang) params.set("lang", lang);
  if (userId) params.set("user_id", userId);
  const query = params.size > 0 ? `?${params.toString()}` : "";
  return forwardDataApiGet<{ items: TtsVoiceOption[] }>(`/v1/tts/voices${query}`);
}
