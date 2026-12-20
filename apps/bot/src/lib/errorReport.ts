import * as Sentry from '@sentry/node';
import { createErrorCode, ERROR_CODE_TAG, formatErrorTime } from '@sirubot/utils/errorCode';

export interface ErrorStamp {
	code: string;
	time: string;
}

// Sends the error to Sentry tagged with a fresh code; the same code goes into the reply so a screenshot finds the event.
export function reportError(error: unknown, configure?: (scope: Sentry.Scope) => void): ErrorStamp {
	const stamp = { code: createErrorCode(), time: formatErrorTime(new Date()) };
	Sentry.withScope((scope) => {
		scope.setTag(ERROR_CODE_TAG, stamp.code);
		configure?.(scope);
		Sentry.captureException(error);
	});
	return stamp;
}

export function errorStampLine(stamp: ErrorStamp): string {
	return `-# 오류 코드 \`${stamp.code}\` · ${stamp.time}`;
}
