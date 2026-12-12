import Image, { type ImageProps } from "next/image";

// Hosts allowed in next.config.ts images.remotePatterns.
const OPTIMIZED_HOSTS = new Set(["res.cloudinary.com", "img.youtube.com", "images.unsplash.com"]);

function canOptimize(src: string) {
  if (src.startsWith("/") && !src.startsWith("//")) return true;
  try {
    const url = new URL(src);
    return url.protocol === "https:" && OPTIMIZED_HOSTS.has(url.hostname);
  } catch {
    return false;
  }
}

type SmartImageProps = Omit<ImageProps, "src"> & { src: string };

/**
 * next/image for CMS images: resized and served as AVIF/WebP when the image
 * is local or on a known host, and passed through unchanged otherwise, so an
 * image URL from another host never breaks the page.
 */
export default function SmartImage({ src, alt, ...props }: SmartImageProps) {
  return <Image src={src} alt={alt} unoptimized={!canOptimize(src)} {...props} />;
}
