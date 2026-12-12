import React from "react";
import Navbar from "@/components/layout/Navbar";
import Footer from "@/components/layout/Footer";

// Public pages are prerendered and refreshed in the background at most
// every hour. CMS edits refresh them right away through revalidateTag.
export const revalidate = 3600;

export default function PublicLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-bg-soft text-text flex flex-col selection:bg-accent selection:text-primary relative">
      {/* Public Header Navbar */}
      <Navbar />

      {/* Main Sections Body */}
      <main className="flex-grow">{children}</main>

      {/* Page Layout Footer */}
      <Footer />
    </div>
  );
}
