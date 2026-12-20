import { notFound } from "next/navigation";

import { NotFoundPreview } from "./not-found-preview";

export default function NotFoundDesignPage() {
	if (process.env.NODE_ENV === "production") notFound();

	return <NotFoundPreview />;
}
