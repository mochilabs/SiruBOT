import { Suspense } from "react";
import type { Metadata } from "next";

import { DiscordEmbedLink } from "@/components/discord-embed";
import { DevActivitySection } from "@/components/home/dev-activity-section";
import { FaqSection } from "@/components/home/faq-section";
import { FeaturesSection } from "@/components/home/features-section";
import { HeroSection } from "@/components/home/hero-section";
import { HomeJsonLd } from "@/components/home/home-json-ld";
import { InviteTicketSection } from "@/components/home/invite-ticket-section";
import { PromiseSection } from "@/components/home/promise-section";
import { SITE_DESCRIPTION, SITE_TITLE } from "@/lib/site-metadata";

export const metadata: Metadata = {
  title: { absolute: SITE_TITLE },
  description: SITE_DESCRIPTION,
};

export default function Home() {
	return (
		<div className="w-full relative isolate min-h-[calc(100svh-var(--navbar-h))]">
			<DiscordEmbedLink name="home" />
			<HomeJsonLd />
			<HeroSection />

			<FeaturesSection />

			<PromiseSection />

			<Suspense fallback={null}>
				<DevActivitySection />
			</Suspense>

			<FaqSection />

			<InviteTicketSection />
		</div>
	);
}
