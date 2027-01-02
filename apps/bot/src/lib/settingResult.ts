import { WARN_COLOR, emoji, type AppEmojiFallbackKey } from '@sirubot/utils';
import { notice } from './notice.ts';
import { onOff } from './onOff.ts';

type SettingResultProps = {
	icon: AppEmojiFallbackKey;
	title: string;
	details?: string[];
	hint?: string;
};

export function settingResultView({ icon, title, details = [], hint }: SettingResultProps) {
	const lines = [`### ${emoji(icon)} ${title}`, ...details];
	if (hint) lines.push(`-# ${hint}`);
	return notice(lines.join('\n'));
}

type ChannelToggleProps = {
	icon: AppEmojiFallbackKey;
	label: string;
	enabled: boolean;
	channelId: string;
	/** Server default after the change; other channels without their own value follow it. */
	defaultEnabled: boolean;
	hint?: string;
};

export function channelToggleView({ icon, label, enabled, channelId, defaultEnabled, hint }: ChannelToggleProps) {
	const details = [
		`<#${channelId}> 채널에서 ${enabled ? '켰어요' : '껐어요'}.`,
		`다른 채널은 그대로예요. 따로 정하지 않은 채널은 서버 기본값(${onOff(defaultEnabled)})을 따라요.`
	];
	return settingResultView({ icon, title: `${label} ${onOff(enabled)}`, details, hint });
}
export function settingWarningView(title: string, lines: string[]) {
	return notice([`### ${emoji('warning')} ${title}`, ...lines].join('\n'), WARN_COLOR);
}
