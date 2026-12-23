import { emoji } from '@sirubot/utils';
import { notice } from '../../../../lib/notice.ts';

export function nowplayingEmpty() {
	return notice(`${emoji('volume_muted')} 현재 재생 중인 곡이 없어요.`);
}
