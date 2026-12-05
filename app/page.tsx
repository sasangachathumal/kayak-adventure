import Navbar from "@/components/shared/Navbar";
import Hero from "@/components/landing/Hero";
import About from "@/components/landing/About";
import GalleryPreview from "@/components/landing/GalleryPreview";
import Testimonials, { type TestimonialItem } from "@/components/landing/Testimonials";
import FAQ from "@/components/landing/FAQ";
import CTA from "@/components/shared/CTA";
import Footer from "@/components/shared/Footer";
import ScrollToTop from "@/components/shared/ScrollToTop";
import Preloader from "@/components/shared/Preloader";
import {
  getTestimonialsForSite,
  getFeaturedGallery,
  getFAQs,
  getSiteSettings,
} from "@/lib/content";
import { isVisibleFaq, isVisibleFeaturedItem, isVisibleTestimonial } from "@/lib/visibility";

export const dynamic = "force-dynamic";

// Testimonials and FAQs follow the same rule:
//   never saved / KV error  → built-in content
//   saved, nothing visible  → section is left off the page
//   saved, items visible    → those items
// The featured gallery is never hidden: the carousel always pads with its
// built-in photos, and shows only those when no owner photos are visible.
export default async function Home() {
  const [cmsTestimonials, cmsFeaturedGallery, faqs, siteSettings] = await Promise.all([
    getTestimonialsForSite(),
    getFeaturedGallery(),
    getFAQs(), // already falls back to DEFAULT_FAQS when never saved / KV error
    getSiteSettings(),
  ]);

  // undefined = use the component's built-in testimonials
  const testimonialItems: TestimonialItem[] | undefined = cmsTestimonials
    ?.filter(isVisibleTestimonial)
    .map((t) => ({
      quote: t.quote,
      author: t.name,
      location: t.location,
      rating: t.rating ?? 5,
      platform: t.platform,
      image: t.avatarKey ? `/api/media/${t.avatarKey}` : undefined,
    }));
  const showTestimonials = testimonialItems === undefined || testimonialItems.length > 0;

  const featuredImages = cmsFeaturedGallery
    .filter(isVisibleFeaturedItem)
    .map((item) => `/api/media/${item.key}`);

  const visibleFaqs = faqs.filter(isVisibleFaq);

  return (
    <main className="flex-1 flex flex-col">
      <Preloader />
      <ScrollToTop />
      <Navbar settings={siteSettings} />
      <Hero settings={siteSettings} />
      <About />
      {/* undefined → built-in featured photos only */}
      <GalleryPreview images={featuredImages.length > 0 ? featuredImages : undefined} />
      {showTestimonials && <Testimonials items={testimonialItems} />}
      {visibleFaqs.length > 0 && <FAQ items={visibleFaqs} />}
      <CTA settings={siteSettings} />
      <Footer settings={siteSettings} />
    </main>
  );
}
