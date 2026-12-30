import { emoji } from '@sirubot/utils';
import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import type { ConfirmOptions } from '../../../../lib/confirmation.ts';
import { commandCode } from '../../../../lib/commandMention.ts';
import { notice } from '../../../../lib/notice.ts';
import type { UserDataSummary } from '../../application/userDataService.ts';
import { aiMemoryId, privacyId } from '../customIds.ts';

/** settings는 개인 설정과 기억만, account는 플레이리스트와 로그인 정보까지 모두 지워요. */
export type EraseScope = 'settings' | 'account';

const memoryCount = (summary: UserDataSummary) =>
	`AI 장기 기억 ${summary.memoryFacts}개, 단기 기억 ${summary.shortTermTurns}개${summary.hasShortTermSummary ? ' (대화 요약 포함)' : ''}`;
const activityCount = (summary: UserDataSummary) =>
	`게임 전적 ${summary.gameRecords}건, 출석 ${summary.checkins}일, 생일 축하 ${summary.birthdayOptIns}곳, 나눔 참여 ${summary.giveawayEntries}건`;

export function privacyView(summary: UserDataSummary) {
	const button = (customId: string, label: string, style: ButtonStyle) => new ButtonBuilder().setCustomId(customId).setLabel(label).setStyle(style);
	return notice(
		[
			`### ${emoji('lock')} 저장된 내 데이터`,
			`${emoji('robot')} ${memoryCount(summary)}`,
			`${emoji('cake')} 생일 ${summary.hasBirthday ? '등록됨' : '없음'}, 소개 ${summary.hasIntro ? '등록됨' : '없음'}, 생일 축하를 켠 서버 ${summary.birthdayOptIns}곳`,
			`${emoji('speech')} 읽어주기 설정 서버 ${summary.ttsSettings}개`,
			`${emoji('gamepad')} 게임 전적 ${summary.gameRecords}건, 출석 ${summary.checkins}일, 나눔 참여 ${summary.giveawayEntries}건`,
			`${emoji('music_note')} 플레이리스트 ${summary.playlists}개, EQ 프리셋 ${summary.eqPresets}개, 음악 이용 기록 ${summary.listeningHistory}건`,
			`${emoji('lock')} 대시보드 로그인 정보 ${summary.hasDashboardLogin ? '저장됨 (암호화)' : '없음'}`,
			'-# 채널 AI 대화 기록은 서버 단위라 여기서 지울 수 없어요. 서버 관리자에게 부탁해 주세요. 90일 동안 쓰이지 않으면 저절로 지워져요.'
		].join('\n')
	).addActionRowComponents(
		new ActionRowBuilder<ButtonBuilder>().addComponents(
			button(aiMemoryId.encode('open'), '내 AI 기억', ButtonStyle.Primary),
			button(privacyId.encode('settings'), '설정과 기억 지우기', ButtonStyle.Danger),
			button(privacyId.encode('account'), '모두 지우고 탈퇴', ButtonStyle.Danger)
		)
	);
}

export function eraseConfirmation(scope: EraseScope, summary: UserDataSummary): ConfirmOptions {
	const intro = '모든 서버에서 아래 데이터를 지워요. 되돌릴 수 없어요.';
	if (scope === 'settings') {
		return {
			title: '내 개인 설정과 기억을 지울까요?',
			body: [
				intro,
				`- ${memoryCount(summary)}`,
				'- 생일, 소개, 읽어주기 설정, 만든 목소리, 예전에 올린 복제용 녹음 모두',
				`- ${activityCount(summary)}`,
				'플레이리스트, 즐겨찾기, 음악 이용 기록, 채널 AI 기록은 남아요.'
			].join('\n'),
			confirmLabel: '설정과 기억 지우기'
		};
	}
	return {
		title: '시루봇에서 탈퇴할까요?',
		body: [
			intro,
			'- AI 기억, 생일, 소개, 읽어주기 설정, 만든 목소리, 예전에 올린 복제용 녹음 모두',
			`- ${activityCount(summary)}`,
			`- 플레이리스트 ${summary.playlists}개, EQ 프리셋 ${summary.eqPresets}개, 대시보드 로그인 정보`,
			'음악 이용 기록에서는 회원님 연결만 끊어요. 티켓과 채널 AI 기록은 서버 관리자가 관리해요.'
		].join('\n'),
		confirmLabel: '모두 지우고 탈퇴'
	};
}

export function erasedView(scope: EraseScope, voicesLeft: boolean) {
	return notice(
		[
			`${emoji('trash')} ${scope === 'account' ? '저장된 내 데이터를 모두 지웠어요.' : '개인 설정과 AI 기억, 게임 전적, 출석 기록을 지웠어요.'}`,
			...(voicesLeft
				? [`만든 목소리나 예전에 올린 복제용 녹음은 지우지 못했어요. 잠시 후 ${commandCode('privacy')}에서 다시 지워 주세요.`]
				: []),
			...(scope === 'account' ? ['-# 대시보드는 다시 로그인하면 새로 가입돼요.'] : [])
		].join('\n')
	);
}
