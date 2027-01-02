import {
  type GuildSettingsInvalidateReason,
  MIXER_SETTING_KEYS,
  MUSIC_LIVE_SETTING_KEYS,
  PANEL_SETTING_KEYS,
} from "@sirubot/utils/guildSettingsContract";

import type { GuildSettingsChangeNotice } from "@/lib/data-api/client";

const MIXER_KEY_SET = new Set<string>(MIXER_SETTING_KEYS);
const PANEL_KEY_SET = new Set<string>(PANEL_SETTING_KEYS);
const MUSIC_LIVE_KEY_SET = new Set<string>(MUSIC_LIVE_SETTING_KEYS);

function valueChanged(next: unknown, prev: unknown): boolean {
  if (Array.isArray(next) && Array.isArray(prev)) {
    return next.length !== prev.length || next.some((item, index) => item !== prev[index]);
  }
  return next !== prev;
}

export function diffChangedGuildKeys(
  stored: Record<string, unknown> | null | undefined,
  patch: Record<string, unknown>,
): string[] {
  const keys = Object.keys(patch).filter((key) => patch[key] !== undefined);
  if (!stored) return keys;
  return keys.filter((key) => valueChanged(patch[key], stored[key]));
}

export function buildGuildSettingsInvalidation(
  stored: Record<string, unknown> | null | undefined,
  patch: Record<string, unknown>,
): GuildSettingsChangeNotice | undefined {
  const changedKeys = diffChangedGuildKeys(stored, patch);
  if (changedKeys.length === 0) return undefined;

  const touchesMixer = changedKeys.some((key) => MIXER_KEY_SET.has(key));
  const touchesPanel = changedKeys.some((key) => PANEL_KEY_SET.has(key));
  const touchesMusicLive = changedKeys.some((key) => MUSIC_LIVE_KEY_SET.has(key));

  // Keep scalar reason populated for older bots during rolling deploys while changedKeys carries the full diff.
  let reason: GuildSettingsInvalidateReason | undefined;
  if (touchesMixer) reason = "mixer";
  else if (touchesPanel) reason = "panel";
  else if (touchesMusicLive) reason = "music";

  return reason ? { reason, changedKeys } : { changedKeys };
}
