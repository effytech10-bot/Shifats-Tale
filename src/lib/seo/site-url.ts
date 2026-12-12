/** The one public address of the website, used for canonical links, the sitemap and social cards. */
export const SITE_URL = "https://www.shifatstales.com";

export function absoluteUrl(path: string = "/") {
  return new URL(path, SITE_URL).toString();
}
