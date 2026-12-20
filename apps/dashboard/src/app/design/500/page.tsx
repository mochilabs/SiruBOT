import { notFound } from "next/navigation";

import { ServerErrorPreview } from "./server-error-preview";

export default function ServerErrorDesignPage() {
	if (process.env.NODE_ENV === "production") notFound();

	return <ServerErrorPreview />;
}
