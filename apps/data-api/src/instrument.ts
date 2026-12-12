import * as Sentry from '@sentry/node';
import { scrubSecrets } from '@sirubot/utils/sentry';

const dsn = process.env.SENTRY_DSN;

if (dsn) {
	const environment = process.env.SENTRY_ENVIRONMENT || process.env.NODE_ENV || 'development';
	const release = process.env.SENTRY_RELEASE || process.env.VERSION || 'unknown';

	Sentry.init({
		dsn,
		environment,
		release,
		tracesSampleRate: environment === 'production' ? 0.1 : 1.0,
		beforeSend: (event) => scrubSecrets(event)
	});
	Sentry.setTag('service', 'data-api');
}
