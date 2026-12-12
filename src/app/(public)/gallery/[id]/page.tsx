import React from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { albumsData } from "@/data/albums";
import { getPageSection } from "@/features/website-cms/actions/content-actions";
import AlbumDetailsClient from "./AlbumDetailsClient";

// Detail pages are rendered on first visit, then served from the cache
// and refreshed in the background like the other public pages.
export async function generateStaticParams() {
  return [];
}

async function findAlbum(id: string) {
  const albumsSection = await getPageSection("GALLERY", "GALLERY_ALBUMS");
  const albums = albumsSection?.content?.albums || albumsData;
  return albums.find((a: any) => a.id === id);
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const album = await findAlbum(id);
  if (!album) return { title: "Album Not Found | Shifat's Tales" };

  const title = album.title ? `${album.title} | Photo Gallery | Shifat's Tales` : "Photo Gallery | Shifat's Tales";
  return {
    title,
    description: album.description || "Photos from classes and events at Shifat's Tales.",
    alternates: { canonical: `/gallery/${encodeURIComponent(id)}` },
  };
}

export default async function AlbumDetailsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const album = await findAlbum(id);

  // A missing album returns a real 404, so search engines drop the address.
  if (!album) {
    notFound();
  }

  return <AlbumDetailsClient album={album} />;
}