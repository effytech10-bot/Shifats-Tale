"use client";

import Link from "next/link";
import { useSiteSettings } from "@/lib/providers/SiteSettingsProvider";

/** Contact lines for the privacy policy, from the site's own contact settings. */
export default function PrivacyContact() {
  const site = useSiteSettings();
  return (
    <ul className="list-disc pl-6 space-y-1">
      {site.email ? (
        <li>
          Email:{" "}
          <a className="text-primary underline" href={`mailto:${site.email}`}>
            {site.email}
          </a>
        </li>
      ) : null}
      {site.phone ? <li>Phone: {site.phone}</li> : null}
      <li>
        <Link className="text-primary underline" href="/contact">
          Contact page / যোগাযোগ পাতা
        </Link>
      </li>
    </ul>
  );
}
