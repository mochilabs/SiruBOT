import { createContainer } from '@sirubot/utils';

export function pingView(lines: string[]) {
	return createContainer().addTextDisplayComponents((t) => t.setContent(lines.join('\n')));
}
