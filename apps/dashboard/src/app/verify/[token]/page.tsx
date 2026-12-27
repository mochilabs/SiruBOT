import { cache } from "react";
import type { Metadata } from "next";

import { getTurnstileEnv } from "@/lib/env";
import { readVerifySession } from "@/lib/verify-session";

import { backgroundStyle, BackToServer, VerifyCard, VerifyNotice, verifyPictures } from "./verify-card";
import { VerifyClient } from "./verify-client";

export const dynamic = "force-dynamic";

const getSession = cache(readVerifySession);

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
	const session = await getSession((await params).token);
	return {
		title: { absolute: session ? `${session.guildName} 인증` : "새 멤버 인증" },
		description: "디스코드 서버에 들어온 사람인지 확인하는 페이지예요.",
		robots: { index: false, follow: false },
		// The address is the key to the link, so it is never sent anywhere else.
		referrer: "no-referrer",
		alternates: { canonical: null },
	};
}

export default async function VerifyPage({ params }: { params: Promise<{ token: string }> }) {
	const { token } = await params;
	const session = await getSession(token);
	const turnstile = getTurnstileEnv();
	const guild = session && { id: session.guildId, name: session.guildName, icon: session.guildIcon, banner: session.guildBanner, splash: session.guildSplash };
	const account = session?.memberName ? { name: session.memberName, handle: session.memberHandle, avatar: session.memberAvatar } : null;
	const background = session && guild && verifyPictures(session.page, guild).background;

	return (
		<main className="relative flex min-h-svh flex-col items-center justify-center px-(--page-margin) py-10">
			{background && <div aria-hidden className="fixed inset-0 bg-cover bg-center" style={backgroundStyle(background)} />}
			<div className="relative w-full max-w-md">
				{!session?.usable || !guild ? (
					<VerifyNotice title="쓸 수 없는 링크예요" description="이미 썼거나 10분이 지났어요. 디스코드로 돌아가서 인증 버튼을 다시 눌러 주세요.">
						{session && <BackToServer guildId={session.guildId} page={session.page} />}
					</VerifyNotice>
				) : !turnstile ? (
					<VerifyNotice title="지금은 확인할 수 없어요" description="확인 서비스가 잠시 멈췄어요. 몇 분 뒤에 이 페이지를 다시 열어 주세요." />
				) : (
					<VerifyCard page={session.page} guild={guild}>
						<VerifyClient token={token} siteKey={turnstile.siteKey} page={session.page} guildId={session.guildId} guildName={session.guildName} account={account} />
					</VerifyCard>
				)}
			</div>
		</main>
	);
}
