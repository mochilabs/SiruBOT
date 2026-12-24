import { emoji } from '@sirubot/utils';
import type { ConfirmOptions } from '../../../../lib/confirmationView.ts';
import { notice } from '../../../../lib/notice.ts';

export const STOP_CONFIRM_MIN_QUEUED = 5;

export const stop = () => notice(`${emoji('stop')} 재생을 멈췄어요.`);

export const stopConfirmation = (queued: number): ConfirmOptions => ({
	title: '재생을 멈추고 대기열을 비울까요?',
	body: `대기열에 담긴 곡 ${queued}곡이 모두 사라지고 되돌릴 수 없어요.`,
	confirmLabel: '멈추고 비우기',
	cancelLabel: '계속 들을래요'
});
