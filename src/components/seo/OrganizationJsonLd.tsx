import type { SiteInfo } from "@/data/site";
import { SITE_URL, absoluteUrl } from "@/lib/seo/site-url";

/** A social profile link only counts when it points at a real page, not a bare site like https://facebook.com. */
function isProfileUrl(url?: string) {
  if (!url) return false;
  try {
    const { pathname } = new URL(url);
    return pathname.replace(/\/+$/, "").length > 0;
  } catch {
    return false;
  }
}

/**
 * Structured data that tells search engines who runs the site, where it is
 * and how to reach it. Built from the same settings the footer shows.
 */
export default function OrganizationJsonLd({ settings }: { settings: SiteInfo }) {
  const name = settings.coachingCenterName.split(/\s[—-]\s/)[0].trim() || settings.coachingCenterName;
  const sameAs = [settings.facebookUrl, settings.youtubeUrl].filter(isProfileUrl);

  const data = {
    "@context": "https://schema.org",
    "@type": ["EducationalOrganization", "LocalBusiness"],
    "@id": `${SITE_URL}/#organization`,
    name,
    url: absoluteUrl("/"),
    logo: absoluteUrl("/images/logo.png"),
    image: absoluteUrl("/opengraph-image"),
    description: settings.shortDescription,
    telephone: settings.phone,
    email: settings.email,
    address: {
      "@type": "PostalAddress",
      streetAddress: settings.address,
      addressCountry: "BD",
    },
    founder: {
      "@type": "Person",
      name: settings.teacherName,
    },
    ...(sameAs.length > 0 ? { sameAs } : {}),
  };

  return (
    <script
      type="application/ld+json"
      // JSON-LD has to be raw JSON; "<" is escaped so the content can't close the tag.
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }}
    />
  );
}
