import type { MetadataRoute } from "next";
import { absoluteUrl } from "@/lib/seo/site-url";
import { getPublicPageSection, getPublicSectionItems } from "@/features/website-cms/lib/public-content";
import { formatAllNewsEventItems } from "@/app/(public)/news-events/news-events-data";
import { albumsData } from "@/data/albums";
import { projectsData } from "@/data/about";

// Rebuilt at most once an hour, like the public pages.
export const revalidate = 3600;

type Entry = MetadataRoute.Sitemap[number];

const STATIC_PAGES: { path: string; changeFrequency: Entry["changeFrequency"]; priority: number }[] = [
  { path: "/", changeFrequency: "weekly", priority: 1 },
  { path: "/courses", changeFrequency: "monthly", priority: 0.9 },
  { path: "/results", changeFrequency: "monthly", priority: 0.8 },
  { path: "/about", changeFrequency: "monthly", priority: 0.8 },
  { path: "/news-events", changeFrequency: "weekly", priority: 0.8 },
  { path: "/contact", changeFrequency: "yearly", priority: 0.7 },
  { path: "/class-routine", changeFrequency: "monthly", priority: 0.7 },
  { path: "/academic-calendar", changeFrequency: "monthly", priority: 0.6 },
  { path: "/materials", changeFrequency: "monthly", priority: 0.6 },
  { path: "/gallery", changeFrequency: "monthly", priority: 0.6 },
  { path: "/reviews", changeFrequency: "monthly", priority: 0.6 },
  { path: "/privacy/omr-scanner", changeFrequency: "yearly", priority: 0.3 },
];

function isUsableId(id: unknown): id is string {
  return typeof id === "string" && id.length > 0 && !id.startsWith("cms-");
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [newsItems, gallerySection, projectsSection] = await Promise.all([
    getPublicSectionItems("NEWS_EVENTS_ITEMS"),
    getPublicPageSection("GALLERY", "GALLERY_ALBUMS"),
    getPublicPageSection("ABOUT", "ABOUT_PROJECTS"),
  ]);

  const entries: MetadataRoute.Sitemap = STATIC_PAGES.map((page) => ({
    url: absoluteUrl(page.path),
    changeFrequency: page.changeFrequency,
    priority: page.priority,
  }));

  const addDetailPages = (base: string, ids: unknown[], priority: number) => {
    const seen = new Set<string>();
    for (const id of ids) {
      if (!isUsableId(id) || seen.has(id)) continue;
      seen.add(id);
      entries.push({
        url: absoluteUrl(`${base}/${encodeURIComponent(id)}`),
        changeFrequency: "monthly",
        priority,
      });
    }
  };

  addDetailPages(
    "/news-events",
    formatAllNewsEventItems(newsItems).map((item) => item.id),
    0.5
  );

  const albums: any[] = gallerySection?.content?.albums || albumsData;
  addDetailPages("/gallery", albums.map((album) => album?.id), 0.4);

  const projects: any[] = projectsSection?.content?.projects || projectsData;
  addDetailPages("/projects", projects.map((project) => project?.id), 0.4);

  return entries;
}
