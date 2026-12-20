import { Suspense } from "react";
import type { Metadata } from "next";

import { DiscordEmbedLink } from "@/components/discord-embed";
import { DevActivitySection } from "@/components/home/dev-activity-section";
import { FaqSection } from "@/components/home/faq-section";
import { FeatureShowcaseSection } from "@/components/home/feature-showcase-section";
import { FeaturesSection } from "@/components/home/features-section";
import { HeroSection } from "@/components/home/hero-section";
import { HomeJsonLd } from "@/components/home/home-json-ld";
import { HomeTracksProvider } from "@/components/home/home-tracks-context";
import { InviteTicketSection } from "@/components/home/invite-ticket-section";
import { getHomeTopTracks } from "@/lib/home-top-tracks";
import { markdownAlternates } from "@/lib/markdown-twin";
import { SITE_DESCRIPTION, SITE_TITLE } from "@/lib/site-metadata";

export const metadata: Metadata = {
  title: { absolute: SITE_TITLE },
  description: SITE_DESCRIPTION,
  alternates: markdownAlternates("/"),
};

export default async function Home() {
	const tracks = await getHomeTopTracks();
	return (
		<main className="w-full relative isolate min-h-[calc(100svh-var(--navbar-h))]">
			<DiscordEmbedLink name="home" />
			<HomeJsonLd />
			<HomeTracksProvider tracks={tracks}>
				<HeroSection />

				<FeaturesSection />
			</HomeTracksProvider>

			<Suspense fallback={null}>
				<DevActivitySection />
			</Suspense>

			<FeatureShowcaseSection />

			<InviteTicketSection />

			<FaqSection />
		</main>
	);
}
