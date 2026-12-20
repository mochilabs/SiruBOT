import { notFound } from "next/navigation";

import { LoginPreview } from "./login-preview";

export default function LoginDesignPage() {
	if (process.env.NODE_ENV === "production") notFound();

	return <LoginPreview />;
}
