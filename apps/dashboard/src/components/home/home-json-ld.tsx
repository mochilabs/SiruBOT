import { SITE_DESCRIPTION, SITE_NAME } from "@/lib/site-metadata";

const APP_URL = (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/+$/, "");

const jsonLd = {
	"@context": "https://schema.org",
	"@type": "SoftwareApplication",
	name: SITE_NAME,
	description: SITE_DESCRIPTION,
	url: APP_URL,
	applicationCategory: "MultimediaApplication",
	operatingSystem: "Discord",
	inLanguage: "ko",
	offers: { "@type": "Offer", price: "0", priceCurrency: "KRW" },
};

export function HomeJsonLd() {
	return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />;
}
