import { emoji } from '@sirubot/utils';
import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import type { GameRecords } from '../application/gameRecords.ts';
import { gameId } from './customIds.ts';
import { textContainer } from './views/textContainer.ts';

export const GUESS_MAX_ATTEMPTS = 6;

interface GuessPlayer {
	id: string;
}

export function guessSessionKey(guildId: string, userId: string): string {
	return `${guildId}:${userId}`;
}

function withButton(view: ReturnType<typeof textContainer>, action: 'guessOpen' | 'guessStart', label: string, style: ButtonStyle) {
	return view.addActionRowComponents(
		new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId(gameId.encode(action)).setLabel(label).setStyle(style))
	);
}

export function startGuessGame(records: GameRecords, guildId: string, user: GuessPlayer) {
	records.startGuessSession(guessSessionKey(guildId, user.id), Math.floor(Math.random() * 100) + 1, GUESS_MAX_ATTEMPTS);
	return withButton(
		textContainer([`### ${emoji('dice')} 숫자맞히기 시작!`, `1~100 사이 숫자를 맞혀 보세요. 기회는 **${GUESS_MAX_ATTEMPTS}번**이에요.`]),
		'guessOpen',
		'숫자 입력하기',
		ButtonStyle.Primary
	);
}

export function guessClosedView() {
	return withButton(textContainer([`${emoji('clock')} 시간이 지나 게임이 끝났어요.`]), 'guessStart', '새 게임', ButtonStyle.Primary);
}

export type GuessOutcome = { kind: 'no-session' } | { kind: 'view'; view: ReturnType<typeof textContainer> };

export async function playGuess(records: GameRecords, guildId: string, user: GuessPlayer, guess: number): Promise<GuessOutcome> {
	const sessionKey = guessSessionKey(guildId, user.id);
	const session = records.getGuessSession(sessionKey);
	if (!session) return { kind: 'no-session' };

	if (guess === session.target) {
		const used = GUESS_MAX_ATTEMPTS - session.attempts + 1;
		records.endGuessSession(sessionKey);
		const prevBest = await records.getGuessBest(user.id);
		const isNewBest = prevBest == null || used < prevBest;
		await records.recordGameResult(user.id, 'guess', 'win', { attempts: used });
		const recordLine = isNewBest
			? `${emoji('trophy')} ${prevBest == null ? `개인 기록으로 **${used}번** 저장했어요!` : `개인 최고 기록 갱신! (${prevBest}번 → **${used}번**)`}`
			: `-# 개인 최고 기록: ${prevBest}번`;
		return {
			kind: 'view',
			view: withButton(
				textContainer([
					`### ${emoji('party')} 정답!`,
					`정답은 **${guess}**, **${used}번** 만에 맞혔어요${used === 1 ? `, 한 번에?! ${emoji('target')}` : '!'}`,
					recordLine
				]),
				'guessStart',
				'새 게임',
				ButtonStyle.Primary
			)
		};
	}

	session.attempts -= 1;
	if (session.attempts <= 0) {
		records.endGuessSession(sessionKey);
		await records.recordGameResult(user.id, 'guess', 'loss', { target: session.target });
		return {
			kind: 'view',
			view: withButton(
				textContainer([
					`### ${emoji('boom')} 게임 오버`,
					`고른 숫자: **${guess}**, 정답: **${session.target}**`,
					`기회 ${GUESS_MAX_ATTEMPTS}번을 다 썼어요. 한 판 더 해 볼까요?`
				]),
				'guessStart',
				'새 게임',
				ButtonStyle.Primary
			)
		};
	}

	const hint = guess < session.target ? `${emoji('arrow_up')} 더 높아요` : `${emoji('arrow_down')} 더 낮아요`;
	return {
		kind: 'view',
		view: withButton(
			textContainer([`### ${emoji('eye')} 힌트`, `고른 숫자: **${guess}** → ${hint}`, `남은 기회: **${session.attempts}번**`]),
			'guessOpen',
			'숫자 입력하기',
			ButtonStyle.Primary
		)
	};
}
