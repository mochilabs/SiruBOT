import { redirect } from "next/navigation";

import { auth } from "@/lib/auth";
import { loginPath } from "@/lib/login-path";

import { ServersListClient } from "./servers-list-client";

export default async function ServersPage() {
	const session = await auth();
	if (!session?.user?.id) {
		redirect(loginPath("/servers"));
	}

	return <ServersListClient />;
}
