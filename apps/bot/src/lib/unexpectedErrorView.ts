import { container } from '@sapphire/framework';
import { getConfig } from './config.ts';
import { errorView, type ErrorViewOptions } from './errorView.ts';
import { errorStampLine, type ErrorStamp } from './errorReport.ts';

export async function unexpectedErrorView(message: string, options: Pick<ErrorViewOptions, 'accentColor'> & { stamp?: ErrorStamp } = {}) {
	const { stamp, ...viewOptions } = options;
	const text = await container.incidentNotice.appendTo(message).catch(() => message);
	return errorView(stamp ? `${text}\n${errorStampLine(stamp)}` : text, { ...viewOptions, supportUrl: getConfig().links.supportServerUrl });
}
