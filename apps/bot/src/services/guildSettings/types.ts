import type { EmbedFixSite, EmbedFixTranslateLang } from '@sirubot/utils';
import type { ChannelToggle } from '@sirubot/utils/guildSettingsContract';

export { normalizeTextChannelMode, type TextChannelModeSetting as TextChannelMode } from '@sirubot/utils/guildSettingsContract';

export {
	channelToggleValue,
	isChannelToggleActiveAnywhere,
	readChannelToggle,
	resolveChannelToggle,
	type ChannelToggle,
	type ChannelToggleFeature
} from '@sirubot/utils/guildSettingsContract';

export type ChatToolName = 'emojiEnlarge' | 'quote' | 'embedFix';

export interface ChatToolSettings {
	emojiEnlarge: ChannelToggle;
	quote: ChannelToggle;
	embedFix: ChannelToggle;
	embedFixSites: EmbedFixSite[];
	embedFixSuppressOriginal: boolean;
	embedFixTranslateLang: EmbedFixTranslateLang;
	countingEnabled: boolean;
	countingChannelId: string | null;
	flightEnabled: boolean;
}

export interface MixerSettings {
	silenceSkip: boolean;
	crossfadeEnabled: boolean;
	crossfadeMs: number;
	normalizationEnabled: boolean;
	automixEnabled: boolean;
}
