import type { Metadata } from "next";
import { buildMetadata } from "@/lib/seo";
import { getSiteSettings } from "@/lib/content";
import { getBookingByManageToken } from "@/lib/bookings/repo";
import { toManageView } from "@/lib/bookings/transitions";
import type { ManageView } from "@/lib/bookings/types";
import Navbar from "@/components/shared/Navbar";
import BookPageHero from "@/components/book/BookPageHero";
import ManageBooking from "@/components/booking/ManageBooking";
import Footer from "@/components/shared/Footer";
import ScrollToTop from "@/components/shared/ScrollToTop";
import Preloader from "@/components/shared/Preloader";

// The customer's manage link (docs/booking-feature.md §7). The token in the URL is the only
// credential, so the page is never indexed, never sends a referrer, and is not cached
// (headers also set in next.config.ts; /booking/ is disallowed in robots.ts).
export const metadata: Metadata = buildMetadata({
  title: "Your Booking | Kayak Adventure",
  description: "Check or cancel your Kayak Adventure booking.",
  robots: { index: false, follow: false, googleBot: { index: false, follow: false } },
  referrer: "no-referrer",
  alternates: { canonical: null },
});

export const dynamic = "force-dynamic";

export default async function ManageBookingPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const settings = await getSiteSettings();

  let view: ManageView | null = null;
  let loadFailed = false;
  try {
    const booking = await getBookingByManageToken(token);
    view = booking ? toManageView(booking) : null;
  } catch (err) {
    console.error("Manage page: booking read failed", err);
    loadFailed = true;
  }

  return (
    <main className="flex-1 flex flex-col">
      <Preloader />
      <ScrollToTop />
      <Navbar settings={settings} />
      <BookPageHero
        eyebrow="Your Booking"
        title={
          <>
            Your <span className="italic font-medium">paddle.</span>
          </>
        }
        text="Check the status and details of your booking, or cancel it if your plans change."
      />
      <ManageBooking token={token} initial={view} loadFailed={loadFailed} settings={settings} />
      <Footer settings={settings} />
    </main>
  );
}
