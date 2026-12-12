import { Metadata } from "next";
import MaterialsClient from "./MaterialsClient";
import { getPageSection, getSectionItems } from "@/features/website-cms/actions/content-actions";

export const metadata: Metadata = {
  title: "Study Materials & Resources | Shifat's Tales",
  description: "Access premium study materials, notes, and resources curated by Shifat Sir for academic excellence.",
  alternates: { canonical: "/materials" },
};

export default async function MaterialsPage() {
  const [
    heroData,
    categoriesData,
    materialItems,
  ] = await Promise.all([
    getPageSection("MATERIALS", "MATERIALS_HERO"),
    getPageSection("MATERIALS", "MATERIALS_CATEGORIES"),
    getSectionItems("MATERIALS_ITEMS"),
  ]);

  const categories = categoriesData?.content?.categories || [];

  return <MaterialsClient heroData={heroData} materialItems={materialItems} categories={categories} />;
}
