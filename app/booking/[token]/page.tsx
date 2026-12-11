import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { Mail, Phone } from "lucide-react";
import { FACEBOOK_URL, GOOGLE_MAPS_DIRECTIONS_URL, buildMetadata } from "@/lib/seo";
import { getContactLinks, getSiteSettings } from "@/lib/content";
import { getFeatureState, ownerFlagOn } from "@/lib/features";
import type { SiteSettings } from "@/lib/types";
import { getBookingByManageToken } from "@/lib/bookings/repo";
import { toManageView } from "@/lib/bookings/transitions";
import type { ManageView } from "@/lib/bookings/types";
import ManageBooking from "@/components/booking/ManageBooking";
import Section from "@/components/shared/Section";
import ScrollToTop from "@/components/shared/ScrollToTop";
import Preloader from "@/components/shared/Preloader";
import { FacebookIcon, WhatsAppIcon } from "@/components/shared/NavbarIcons";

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

// This page has its own slim header and footer (no menu, hero or site links): the customer
// is here to check one booking.

const socialLinkClass =
  "inline-flex items-center justify-center size-9 rounded-full text-zinc-600 hover:bg-zinc-100 hover:text-brand transition-all duration-300";

function BookingHeader({ settings }: { settings: SiteSettings }) {
  const contact = getContactLinks(settings);
  return (
    <Section as="header" className="bg-[#f0efeb] border-b border-zinc-200/80" containerClassName="flex items-center justify-between gap-4 py-5 px-5 min-[400px]:px-8">
      <Link href="/" className="flex items-center gap-3 select-none">
        <div className="relative size-10 shrink-0">
          <Image src="/logo-with-no-text.svg" alt="Kayak Adventure Logo Icon" fill sizes="40px" className="object-contain" />
        </div>
        <div className="flex flex-col justify-center -space-y-0.5">
          <span className="font-logo text-[26px] leading-none tracking-normal text-zinc-900">KAYAK</span>
          <span className="font-sans text-[8px] font-bold tracking-[0.43em] leading-none text-zinc-800 mt-0.5">ADVENTURE</span>
        </div>
      </Link>

      <div className="flex items-center h-11.5 px-1.25 gap-1.5 rounded-full border border-zinc-200/60 bg-white shadow-sm select-none">
        <Link href={contact.waUrl} target="_blank" rel="noopener noreferrer" className={socialLinkClass} aria-label="WhatsApp">
          <WhatsAppIcon className="size-4" />
        </Link>
        <div className="w-px h-4.5 bg-zinc-200" />
        <Link href={FACEBOOK_URL} target="_blank" rel="noopener noreferrer" className={socialLinkClass} aria-label="Facebook">
          <FacebookIcon className="size-4" />
        </Link>
      </div>
    </Section>
  );
}

function BookingFooter({ settings }: { settings: SiteSettings }) {
  const contact = getContactLinks(settings);
  return (
    <Section as="footer" className="bg-[#f0efeb] border-t border-zinc-200/80" containerClassName="flex flex-col md:flex-row items-center justify-between gap-4 py-8 text-center md:text-left">
      <div className="flex flex-col min-[480px]:flex-row items-center gap-3 min-[480px]:gap-6 font-sans text-[13.5px] text-zinc-600">
        <Link href={contact.telUrl} className="inline-flex items-center gap-2 hover:text-brand transition-colors">
          <Phone className="size-4 text-brand shrink-0" />
          {contact.phoneNumber}
        </Link>
        <Link href={contact.mailtoUrl} className="inline-flex items-center gap-2 hover:text-brand transition-colors break-all">
          <Mail className="size-4 text-brand shrink-0" />
          {contact.email}
        </Link>
      </div>
      <span className="font-sans text-xs text-zinc-500">
        &copy; {new Date().getFullYear()} Kayak Adventure. All rights reserved.
      </span>
    </Section>
  );
}

export default async function ManageBookingPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [settings, features] = await Promise.all([getSiteSettings(), getFeatureState()]);
  // Online booking not enabled on this site (developer's switch): the page doesn't exist.
  if (!features.platform.onlineBooking) notFound();
  const cancelOff = !ownerFlagOn(features, "customerCancel");

  let view: ManageView | null = null;
  let loadFailed = false;
  try {
    const booking = await getBookingByManageToken(token);
    view = booking ? toManageView(booking, { cancelOff }) : null;
  } catch (err) {
    console.error("Manage page: booking read failed", err);
    loadFailed = true;
  }

  return (
    <main className="flex-1 flex flex-col min-h-dvh bg-[#f0efeb]">
      <Preloader />
      <ScrollToTop />
      <BookingHeader settings={settings} />
      <div className="flex-1">
        <ManageBooking
          token={token}
          initial={view}
          loadFailed={loadFailed}
          settings={settings}
          directionsUrl={GOOGLE_MAPS_DIRECTIONS_URL}
        />
      </div>
      <BookingFooter settings={settings} />
    </main>
  );
}
