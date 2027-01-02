import { describe, expect, it } from 'vitest';
import type { UserDataSummary } from '../../application/userDataService.ts';
import { erasedView, eraseConfirmation, privacyView } from './privacy.ts';

const summary: UserDataSummary = {
	memoryFacts: 12,
	shortTermTurns: 8,
	hasShortTermSummary: true,
	hasBirthday: true,
	hasIntro: false,
	ttsSettings: 3,
	gameRecords: 8,
	checkins: 12,
	birthdayOptIns: 2,
	giveawayEntries: 5,
	playlists: 4,
	eqPresets: 1,
	listeningHistory: 402,
	hasDashboardLogin: true
};
const text = (view: { toJSON(): unknown }) => JSON.stringify(view.toJSON());

describe('내 정보 화면', () => {
	it('저장된 개수와 지우는 버튼을 한 화면에 보여줘요', () => {
		const json = text(privacyView(summary));
		expect(json).toContain('AI 장기 기억 12개, 단기 기억 8개 (대화 요약 포함)');
		for (const label of ['내 AI 기억', '설정과 기억 지우기', '모두 지우고 탈퇴']) expect(json).toContain(`"label":"${label}"`);
	});

	it('무엇이 지워지고 무엇이 남는지 확인 창에 적어요', () => {
		expect(eraseConfirmation('settings', summary).body).toContain('플레이리스트, 즐겨찾기, 음악 이용 기록, 채널 AI 기록은 남아요.');
		expect(eraseConfirmation('account', summary).body).toContain('플레이리스트 4개, EQ 프리셋 1개, 대시보드 로그인 정보');
	});

	it('만든 목소리나 복제용 녹음이 남으면 다시 지우는 방법을 안내해요', () => {
		expect(text(erasedView('settings', true))).toContain('`/개인정보`에서 다시');
		expect(text(erasedView('account', false))).not.toContain('만든 목소리');
	});
});
