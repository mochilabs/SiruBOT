"use client";

import { ErrorScreen } from "@/components/error-screen";

import "./globals.css";

// Replaces the root layout, so it brings its own html/body, CSS and dark class; no navbar or providers here.
// ErrorScreen reports to Sentry (client errors) or shows the digest already tagged by onRequestError (server errors).
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
	return (
		<html lang="ko" className="dark">
			<body>
				<title>문제가 생겼어요 | 시루봇</title>
				<ErrorScreen title="문제가 생겼어요" error={error} onRetry={retry} />
			</body>
		</html>
	);
}
