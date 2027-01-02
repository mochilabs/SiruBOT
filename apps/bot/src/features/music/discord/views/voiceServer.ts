import { createContainer, emoji, type AppEmojiFallbackKey } from '@sirubot/utils';
import { ActionRowBuilder, escapeMarkdown, type ButtonBuilder } from 'discord.js';
import { serverStatusButton } from '../../../../lib/dashboardLink.ts';
import type { VoiceServerSample } from '../../application/voiceServerHistory.ts';

/** 이보다 느리면 버튼을 눌렀을 때 늦다고 느껴요. */
const SLOW_PING_MS = 150;

export interface VoiceServerViewProps {
	nodeId: string;
	connected: boolean;
	now: VoiceServerSample;
	/** 켜진 뒤 지난 시간을 글로 적은 것이에요. 모르면 null이에요. */
	uptime: string | null;
	/** 함께 보내는 그래프 파일 이름이에요. 그리지 못했으면 null이에요. */
	imageName: string | null;
}

function status({ connected, now }: VoiceServerViewProps): { icon: AppEmojiFallbackKey; text: string } {
	if (!connected) return { icon: 'status_error', text: '연결이 끊겨서 다시 연결하고 있어요.' };
	if (now.pingMs !== null && now.pingMs > SLOW_PING_MS) return { icon: 'status_wait', text: '연결돼 있지만 응답이 조금 느려요.' };
	return { icon: 'status_on', text: '잘 연결돼 있어요.' };
}

export function voiceServerView(props: VoiceServerViewProps) {
	const { nodeId, now, uptime, imageName } = props;
	const { icon, text } = status(props);
	const facts = [
		now.pingMs !== null && `응답 속도 ${now.pingMs}ms`,
		now.playing !== null && `재생 중인 서버 ${now.playing.toLocaleString('ko-KR')}곳`,
		uptime && `켜진 지 ${uptime}`
	].filter((fact) => fact !== false && fact !== null);
	const lines = [`### ${emoji('radio_wave')} 음성 서버 ${escapeMarkdown(nodeId)}`, `${emoji(icon)} ${text}`];
	if (facts.length > 0) lines.push(`-# ${facts.join(', ')}`);
	const view = createContainer().addTextDisplayComponents((display) => display.setContent(lines.join('\n')));
	if (imageName) {
		const description = `최근 응답 속도와 재생 중인 서버 수 그래프. 지금은 ${facts.join(', ') || '연결이 끊겨 있어요'}`;
		view.addMediaGalleryComponents((gallery) => gallery.addItems((item) => item.setURL(`attachment://${imageName}`).setDescription(description)));
	}
	const dashboard = serverStatusButton('대시보드로 가기')?.setEmoji(emoji('globe'));
	return dashboard ? view.addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(dashboard)) : view;
}
