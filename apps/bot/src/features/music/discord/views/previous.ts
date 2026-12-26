import { emoji, createContainer } from '@sirubot/utils';
import { josa } from '../../../../lib/josa.ts';

export function previousReplayed(title: string) {
	return createContainer().addTextDisplayComponents((text) =>
		text.setContent(`${emoji('arrow_back')} 이전곡 **${title}**${josa(title, '을/를')} 다시 재생해요.`)
	);
}
