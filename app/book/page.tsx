import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { buildMetadata } from "@/lib/seo";
import { getEnv } from "@/lib/cf";
import { getSiteSettings } from "@/lib/content";
import { getFeatureState, ownerFlagOn } from "@/lib/features";
import { bookingDateRange } from "@/lib/bookings/validation";
import Navbar from "@/components/shared/Navbar";
import BookPageHero from "@/components/book/BookPageHero";
import BookingForm from "@/components/book/BookingForm";
import BookingPaused from "@/components/book/BookingPaused";
import Footer from "@/components/shared/Footer";
import ScrollToTop from "@/components/shared/ScrollToTop";
import Preloader from "@/components/shared/Preloader";

// ─── Page-specific SEO metadata ──────────────────────────────────────────────
export const metadata: Metadata = buildMetadata({
  title: "Book a Tour | Kayak Adventure",
  description:
    "Request a guided kayaking tour on Rathgama Lagoon, Hikkaduwa, Sri Lanka. " +
    "Choose a date and preferred time, and we'll confirm your start time on WhatsApp or by email.",
  alternates: { canonical: "/book" },
  openGraph: {
    title: "Book a Tour | Kayak Adventure",
    description: "Request a guided kayaking tour on Rathgama Lagoon, Sri Lanka.",
    url: "/book",
  },
  twitter: {
    title: "Book a Tour | Kayak Adventure",
    description: "Request a guided kayaking tour on Rathgama Lagoon, Sri Lanka.",
  },
});

export const dynamic = "force-dynamic";

// ─── Book Page ────────────────────────────────────────────────────────────────
export default async function BookPage() {
  const [settings, features] = await Promise.all([getSiteSettings(), getFeatureState()]);
  // Not enabled on this site (developer's switch): the page doesn't exist.
  if (!features.platform.onlineBooking) notFound();
  // Paused by the owner: the page stays (Book Now buttons lead here) but shows WhatsApp instead.
  const accepting = ownerFlagOn(features, "onlineBooking");

  // Read at request time (not baked into the build), so each environment uses its own key.
  let turnstileSiteKey = "";
  try {
    turnstileSiteKey = (await getEnv()).TURNSTILE_SITE_KEY ?? "";
  } catch (err) {
    console.error("Book page: could not read TURNSTILE_SITE_KEY", err);
  }

  // Today → 6 months ahead, in Sri Lanka time
  const { min, max } = bookingDateRange();

  return (
    <main className="flex-1 flex flex-col">
      <Preloader />
      <ScrollToTop />
      <Navbar settings={settings} />
      <BookPageHero />
      {accepting ? (
        <BookingForm settings={settings} turnstileSiteKey={turnstileSiteKey} minDate={min} maxDate={max} />
      ) : (
        <BookingPaused settings={settings} />
      )}
      <Footer settings={settings} />
    </main>
  );
}
