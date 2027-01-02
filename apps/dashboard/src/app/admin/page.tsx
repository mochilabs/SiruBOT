import { notFound, redirect } from "next/navigation";

import { AdminDashboard } from "@/components/admin/admin-dashboard";
import Container from "@/components/container";
import { PageHeader } from "@/components/layout/page-header";
import { isDashboardAdmin } from "@/lib/admin-ids";
import { auth } from "@/lib/auth";
import { loginPath } from "@/lib/login-path";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
	const session = await auth();

	if (!session?.user?.id) {
		redirect(loginPath("/admin"));
	}

	if (!isDashboardAdmin(session.user.id)) {
		notFound();
	}

	return (
		<Container>
			<PageHeader title="봇 관리자 패널" />
			<AdminDashboard />
		</Container>
	);
}
