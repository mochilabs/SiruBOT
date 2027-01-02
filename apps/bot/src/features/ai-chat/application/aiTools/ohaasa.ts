import { getZodiacFromDate } from '../../../../features/games/index.ts';
import type { AiToolDeps } from './deps.ts';
import type { AiTool } from './types.ts';

export function createOhaasaTool(deps: Pick<AiToolDeps, 'dataApi' | 'getUserProfile'>): AiTool {
	return {
		name: 'get_ohaasa_horoscope',
		effect: 'read',
		description:
			'오하아사(아사히 방송)의 12별자리 운세를 조회해요. 별자리 이름을 받으면 해당 별자리만 돌려주고, 없으면 프로필에 등록된 생일의 별자리를 자동으로 쓰고, 그것도 없으면 오늘 전체 운세를 돌려줘요. 점괘(rank, content, lucky)를 자연스럽게 한국어로 전달하세요.',
		properties: {
			zodiac: {
				type: 'string',
				description: '별자리 (선택). 예: 염소자리, 물병자리 등. 생략하면 등록된 프로필 생일을 자동 사용해요'
			}
		},
		required: [],
		statusIcon: 'crystal_ball',
		status: '오늘의 운세를 보고 있어요…',
		execute: async (args, ctx) => {
			const daily = await deps.dataApi.fetchOhaasaKo();
			let zodiacArg = String(args.zodiac ?? '').trim();
			if (!zodiacArg && ctx?.userId) {
				const profile = await deps.getUserProfile(ctx.userId).catch(() => null);
				if (profile?.birthMonth != null && profile?.birthDay != null) {
					zodiacArg = getZodiacFromDate(profile.birthMonth, profile.birthDay) ?? '';
				}
			}
			if (!zodiacArg) return JSON.stringify(daily);

			const hit = daily.horoscopes.find(
				(h) => h.zodiacCode === zodiacArg || h.zodiac.ko === zodiacArg || h.zodiac.jp === zodiacArg || h.zodiac.en === zodiacArg
			);
			if (!hit) throw new Error(`별자리를 찾지 못했어요: ${zodiacArg}`);
			return JSON.stringify({ date: daily.date, source: daily.source, ...hit });
		}
	};
}
