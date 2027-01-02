import { createContainer, emoji } from '@sirubot/utils';
import { CONTEXT_MENU_NAMES } from '@sirubot/utils/commandNames';
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, type ContainerBuilder } from 'discord.js';
import { commandCode, commandLabel } from '../../lib/commandMention.ts';
import { helpId } from '../customIds.ts';

/** 명령어 교체 뒤 4주 동안만 두는 안내 화면이에요. 4주 뒤 이 파일과 호출 두 곳만 지우면 돼요. */
export const HELP_CHANGED_NOTICE = '-# 명령어가 깔끔하게 정리됐어요. 예전 명령이 어디로 갔는지 아래 **바뀐 명령 보기**에서 볼 수 있어요.';

export const changedCommandsButton = () =>
	new ButtonBuilder().setCustomId(helpId.encode('changed')).setLabel('바뀐 명령 보기').setEmoji(emoji('clipboard')).setStyle(ButtonStyle.Secondary);

const changedLines = () => [
	`### ${emoji('clipboard')} 바뀐 명령 보기`,
	'하위 명령을 없애고, 자주 쓰는 명령과 화면 버튼으로 정리했어요.',
	'',
	`- \`/음악 볼륨, 반복, 필터, 가사, 일시정지, 이전곡, 시간이동\` → ${commandCode('volume')}처럼 \`음악\` 없이 바로`,
	`- \`/음악 재개\` → ${commandCode('pause')} 한 번 더`,
	`- \`/음악 추천, 재생기록\` → ${commandCode('music')} 또는 ${commandCode('nowplaying')}의 **더 보기**`,
	`- \`/즐겨찾기 *\` → ${commandCode('playlist')} 또는 플레이어의 ${emoji('heart')}`,
	`- \`/tts 켜기, 끄기, 발음*, 음성*\` → ${commandCode('tts')} 화면 안의 버튼`,
	`- \`/tts 말하기\` → ${commandCode('say')} 또는 메시지 오른쪽 클릭 **${CONTEXT_MENU_NAMES['Read Aloud']}**`,
	`- \`/오하아사\` → ${commandCode('horoscope')}`,
	`- \`/주사위, /가위바위보, /숫자맞히기\` → ${commandCode('game')}`,
	`- \`/아바타\` → ${commandCode('profile')} → **아바타 크게 보기**`,
	`- \`/정보, /초대\` → ${commandCode('help')} 메뉴의 **봇 정보와 초대** (${commandCode('ping', '은/는')} 핑만)`,
	`- \`/역할패널 *, /티켓 패널\` → ${commandCode('settings')} 안의 메뉴`,
	'- `/티켓 닫기, 초대, 제외` → 티켓 채널 첫 메시지의 **티켓 닫기**, **사람 추가와 제외**',
	`- \`/날씨 오늘, 내일, 이번주\` → \`${commandLabel('weather')} 위치\` 화면의 날짜 버튼`
];

export function changedCommandsView(): ContainerBuilder {
	return createContainer()
		.addTextDisplayComponents((text) => text.setContent(changedLines().join('\n')))
		.addActionRowComponents(
			new ActionRowBuilder<ButtonBuilder>().addComponents(
				new ButtonBuilder().setCustomId(helpId.encode('home')).setLabel('도움말로').setStyle(ButtonStyle.Secondary)
			)
		);
}
