import * as Sentry from '@sentry/node';

const dsn = process.env.SENTRY_DSN;

if (dsn) {
	const environment = process.env.SENTRY_ENVIRONMENT ?? process.env.NODE_ENV ?? 'development';
	Sentry.init({
		dsn,
		environment,
		release: process.env.SENTRY_RELEASE ?? process.env.VERSION,
		tracesSampleRate: environment === 'production' ? 0.1 : 1.0
	});
}
