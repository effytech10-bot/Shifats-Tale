import { Metadata } from "next";
import HomeClient from "./HomeClient";
import { getPageSection, getSectionItems } from "@/features/website-cms/actions/content-actions";
import { getPublicTestimonials } from "@/features/website-cms/actions/testimonials-actions";
import { getGlobalSettings } from "@/features/website-cms/actions/global-settings";
import OrganizationJsonLd from "@/components/seo/OrganizationJsonLd";

export const metadata: Metadata = {
  title: "Shifat's Tales | Admission & Academic Care",
  description: "Physics and Higher Mathematics coaching for SSC, HSC and university admission tests in Rangunia, Chattogram, taught by Shifat Sir (B.Sc. Engineer, CUET).",
  alternates: { canonical: "/" },
};

export default async function HomePage() {
  const [
    homeHeroSection,
    homeStatsSection,
    homeWhyChooseSection,
    homeTeacherSection,
    homeTopStudentsSection,
    homeYoutubeSection,
    homeGallerySection,
    allCourses,
    homeCoursesSection,
    allStudents,
    homeSuccessSection,
    albumsSection,
    testimonialsData,
    homeTestimonialsSection,
    homeNewsEventsSection,
    newsEventItems,
    siteSettings,
  ] = await Promise.all([
    getPageSection("HOME", "HOME_HERO"),
    getPageSection("HOME", "HOME_STATS"),
    getPageSection("HOME", "HOME_WHY_CHOOSE"),
    getPageSection("HOME", "HOME_TEACHER"),
    getPageSection("HOME", "HOME_TOP_STUDENTS"),
    getPageSection("HOME", "HOME_YOUTUBE_CLASSES"),
    getPageSection("HOME", "HOME_GALLERY"),
    getSectionItems("COURSES_CARDS"),
    getPageSection("HOME", "HOME_FEATURED_COURSES"),
    getSectionItems("RESULTS_STUDENTS"),
    getPageSection("HOME", "HOME_STUDENT_SUCCESS"),
    getPageSection("GALLERY", "GALLERY_ALBUMS"),
    getPublicTestimonials(),
    getPageSection("HOME", "HOME_TESTIMONIALS"),
    getPageSection("HOME", "HOME_NEWS_EVENTS"),
    getSectionItems("NEWS_EVENTS_ITEMS"),
    getGlobalSettings(),
  ]);

  const selectedCourseIds: string[] = homeCoursesSection?.content?.selectedCourseIds || [];
  
  // Filter courses based on selected IDs and preserve the selection order
  const featuredCourses = selectedCourseIds
    .map(id => allCourses.find(c => c.id === id))
    .filter(Boolean);

  // Fallback to all courses if none are selected (for initial state before admin selects any)
  const displayCourses = featuredCourses.length > 0 ? featuredCourses : allCourses.slice(0, 5);

  
  const selectedStudentIds: string[] = homeSuccessSection?.content?.selectedStudentIds || [];
  
  // Filter students based on selected IDs and preserve the selection order
  const featuredStudents = selectedStudentIds
    .map(id => allStudents.find(s => s.id === id))
    .filter(Boolean);

  // Fallback to all students if none are selected
  const displayStudents = featuredStudents.length > 0 ? featuredStudents : allStudents.slice(0, 5);

  // @ts-ignore
  const { albumsData } = await import("@/data/albums");
  const allAlbums = albumsSection?.content?.albums || albumsData;
  const selectedAlbumIds: string[] = homeGallerySection?.content?.selectedAlbumIds || [];
  
  const featuredAlbums = selectedAlbumIds
    .map(id => allAlbums.find((a: any) => a.id === id))
    .filter(Boolean);
    
  const displayAlbums = featuredAlbums.length > 0 ? featuredAlbums : allAlbums.slice(0, 4);

  
  const selectedTestimonialIds: string[] = homeTestimonialsSection?.content?.selectedTestimonialIds || [];
  
  const featuredTestimonials = selectedTestimonialIds
    .map(id => testimonialsData.find(t => t.id === id))
    .filter(Boolean);
    
  const displayTestimonials = featuredTestimonials.length > 0 ? featuredTestimonials : testimonialsData.slice(0, 9);


  return <>
    <OrganizationJsonLd settings={siteSettings} />
    <HomeClient 
    heroData={homeHeroSection}
    statsData={homeStatsSection}
    whyChooseData={homeWhyChooseSection}
    teacherData={homeTeacherSection}
    topStudentsData={homeTopStudentsSection}
    youtubeData={homeYoutubeSection}
    galleryData={homeGallerySection}
    displayAlbums={displayAlbums}
    displayCourses={displayCourses} 
    headerData={homeCoursesSection} 
    displayStudents={displayStudents}
    successHeaderData={homeSuccessSection}
    testimonialsData={displayTestimonials}
    testimonialsHeaderData={homeTestimonialsSection}
    newsEventsData={homeNewsEventsSection}
    newsItems={newsEventItems || []}
  />
  </>;
}
