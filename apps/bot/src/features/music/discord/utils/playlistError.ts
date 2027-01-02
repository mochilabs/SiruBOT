import { container } from '@sapphire/framework';
import { presentError } from '../../../../lib/errorPresenter.ts';
import { reportError } from '../../../../lib/errorReport.ts';

// 컬렉터 안의 오류는 전역 오류 처리로 가지 않아, 내부 오류는 여기서 기록하고 일반 문구로 바꿔요.
export function playlistErrorMessage(error: unknown, genericMessage: string): string {
	const { message, report } = presentError(error, genericMessage);
	if (report) {
		container.logger.error('[playlistError]', error);
		reportError(error);
	}
	return message;
}
