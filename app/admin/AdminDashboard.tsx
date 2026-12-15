'use client';

import * as React from 'react';
import { CheckCircle2, AlertCircle } from 'lucide-react';
import type { GalleryItem, Testimonial, FAQItem, SiteSettings } from '@/lib/types';
import type { BookingSettings } from '@/lib/bookings/types';
import type { OwnerFlags, PlatformFeatures } from '@/lib/flags';
import AdminHeader from './_components/AdminHeader';
import { AdminMobileNav, type AdminTab } from './_components/AdminTabs';
import GalleryTab from './_components/GalleryTab';
import TestimonialsTab from './_components/TestimonialsTab';
import FAQsTab from './_components/FAQsTab';
import SettingsTab from './_components/SettingsTab';
import BookingsTab from './_components/BookingsTab';

interface AdminDashboardProps {
  /** Pending bookings, for the tab badge */
  pendingBookings: number;
  /** From /admin?booking=<id> (owner email link): open this booking's details */
  openBookingId: string | null;
  gallery: GalleryItem[];
  featuredGallery: GalleryItem[];
  testimonials: Testimonial[];
  /** Whether a testimonials list has ever been saved (see getTestimonialsForSite) */
  testimonialsSaved: boolean;
  faqs: FAQItem[];
  settings: SiteSettings;
  /** Admin-only: suggested prices and message templates */
  bookingSettings: BookingSettings;
  /** Booking settings couldn't be read (KV error): their card is read-only */
  bookingSettingsLoadFailed: boolean;
  /** Feature switches: the developer's (platform) and the owner's */
  platform: PlatformFeatures;
  ownerFlags: OwnerFlags;
}

export default function AdminDashboard({
  gallery: initialGallery,
  featuredGallery: initialFeaturedGallery,
  testimonials: initialTestimonials,
  testimonialsSaved: initialTestimonialsSaved,
  faqs: initialFaqs,
  settings: initialSettings,
  bookingSettings: initialBookingSettings,
  bookingSettingsLoadFailed,
  pendingBookings: initialPendingBookings,
  openBookingId,
  platform,
  ownerFlags: initialOwnerFlags,
}: AdminDashboardProps) {
  // No Bookings tab when online booking isn't enabled on the site (developer's switch)
  const bookingEnabled = platform.onlineBooking;
  const hiddenTabs: AdminTab[] = bookingEnabled ? [] : ['bookings'];
  const [tab, setTab] = React.useState<AdminTab>(bookingEnabled ? 'bookings' : 'gallery');
  const [ownerFlags, setOwnerFlags] = React.useState<OwnerFlags>(initialOwnerFlags);
  const [pendingBookings, setPendingBookings] = React.useState(initialPendingBookings);
  const badges = { bookings: pendingBookings };

  const [galleryList, setGalleryList] = React.useState<GalleryItem[]>(initialGallery);
  const [featuredGalleryList, setFeaturedGalleryList] = React.useState<GalleryItem[]>(initialFeaturedGallery);
  const [testimonialsList, setTestimonialsList] = React.useState<Testimonial[]>(initialTestimonials);
  // Items only appear in the list after a successful save, so a non-empty list means
  // a list now exists in KV (adjusting state during render is React's recommended pattern).
  const [testimonialsSaved, setTestimonialsSaved] = React.useState(initialTestimonialsSaved);
  if (!testimonialsSaved && testimonialsList.length > 0) setTestimonialsSaved(true);
  const [faqsList, setFaqsList] = React.useState<FAQItem[]>(initialFaqs);
  const [settings, setSettings] = React.useState<SiteSettings>(initialSettings);
  const [bookingSettings, setBookingSettings] = React.useState<BookingSettings>(initialBookingSettings);

  const [deletingId, setDeletingId] = React.useState<string | null>(null);

  const [feedback, setFeedback] = React.useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // One timer at a time, so an older toast's timer can't close a newer toast early.
  const feedbackTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  React.useEffect(() => () => {
    if (feedbackTimer.current) clearTimeout(feedbackTimer.current);
  }, []);

  function showFeedback(type: 'success' | 'error', message: string) {
    setFeedback({ type, message });
    if (feedbackTimer.current) clearTimeout(feedbackTimer.current);
    feedbackTimer.current = setTimeout(() => {
      feedbackTimer.current = null;
      setFeedback(null);
    }, 4500);
  }

  async function handleLogout() {
    await fetch('/api/admin/logout', { method: 'POST' });
    window.location.href = '/admin/login';
  }

  return (
    <div className="min-h-screen bg-[#f0efeb] pb-24 md:pb-12">
      <AdminHeader
        activeTab={tab}
        onTabChange={setTab}
        onLogout={handleLogout}
        badges={badges}
        hiddenTabs={hiddenTabs}
      />

      <main className="max-w-[1440px] mx-auto px-4 sm:px-8 md:px-16 py-6 sm:py-8">
        {/* Page title */}
        <div className="mb-6 sm:mb-8">
          <h1 className="font-serif text-2xl sm:text-3xl md:text-4xl text-zinc-900 font-medium leading-snug">
            CMS
          </h1>
        </div>

        {/* Animated Tab content */}
        <div key={tab} className="animate-in fade-in-50 slide-in-from-bottom-2 duration-300 ease-out">
          {tab === 'bookings' && bookingEnabled && (
            <BookingsTab
              showFeedback={showFeedback}
              onPendingCount={setPendingBookings}
              openBookingId={openBookingId}
              bookingSettings={bookingSettings}
            />
          )}
          {tab === 'gallery' && (
            <GalleryTab
              galleryList={galleryList}
              setGalleryList={setGalleryList}
              featuredGalleryList={featuredGalleryList}
              setFeaturedGalleryList={setFeaturedGalleryList}
              showFeedback={showFeedback}
              deletingId={deletingId}
              setDeletingId={setDeletingId}
            />
          )}
          {tab === 'testimonials' && (
            <TestimonialsTab
              testimonialsList={testimonialsList}
              setTestimonialsList={setTestimonialsList}
              hasSavedList={testimonialsSaved}
              showFeedback={showFeedback}
              deletingId={deletingId}
              setDeletingId={setDeletingId}
            />
          )}
          {tab === 'faqs' && (
            <FAQsTab
              faqsList={faqsList}
              setFaqsList={setFaqsList}
              showFeedback={showFeedback}
            />
          )}
          {tab === 'settings' && (
            <SettingsTab
              settings={settings}
              setSettings={setSettings}
              bookingSettings={bookingSettings}
              setBookingSettings={setBookingSettings}
              bookingSettingsLoadFailed={bookingSettingsLoadFailed}
              platform={platform}
              ownerFlags={ownerFlags}
              setOwnerFlags={setOwnerFlags}
              showFeedback={showFeedback}
            />
          )}
        </div>
      </main>

      {/* Mobile Bottom Navigation Bar */}
      <AdminMobileNav activeTab={tab} onTabChange={setTab} badges={badges} hiddenTabs={hiddenTabs} />

      {/* Feedback toast */}
      {feedback && (
        <div
          className={`fixed bottom-20 left-4 right-4 sm:left-auto sm:right-6 md:bottom-6 sm:max-w-sm z-50 flex items-center gap-3 px-4 sm:px-5 py-3 sm:py-4 rounded-2xl shadow-xl border text-sm font-medium animate-in slide-in-from-bottom-4 duration-300 ${
            feedback.type === 'success'
              ? 'bg-white border-emerald-200 text-emerald-800'
              : 'bg-white border-red-200 text-red-800'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
          ) : (
            <AlertCircle className="w-5 h-5 text-red-500 shrink-0" />
          )}
          <span className="truncate">{feedback.message}</span>
        </div>
      )}
    </div>
  );
}
