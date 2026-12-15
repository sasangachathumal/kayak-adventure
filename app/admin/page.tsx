import { redirect } from 'next/navigation';
import { isAuthed } from '@/lib/auth';
import {
  getGallery,
  getFeaturedGallery,
  getTestimonialsForSite,
  getFAQs,
  getSiteSettings,
  getBookingSettingsForWrite,
} from '@/lib/content';
import { countPending } from '@/lib/bookings/repo';
import { getFeatureState } from '@/lib/features';
import AdminDashboard from './AdminDashboard';

export const dynamic = 'force-dynamic';

type Props = { searchParams: Promise<{ booking?: string | string[] }> };

// Booking ids are UUIDs; anything else in ?booking= is ignored.
const BOOKING_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function AdminPage({ searchParams }: Props) {
  const { booking } = await searchParams;
  const bookingId = typeof booking === 'string' && BOOKING_ID.test(booking) ? booking : null;

  const authed = await isAuthed();
  if (!authed) {
    // Keep the deep link (/admin?booking=<id>, used in owner emails) through the login.
    redirect(bookingId ? `/admin/login?next=${encodeURIComponent(`/admin?booking=${bookingId}`)}` : '/admin/login');
  }

  // Booking parts only when online booking is enabled on the site (developer's switch)
  const features = await getFeatureState();
  const bookingEnabled = features.platform.onlineBooking;

  const [gallery, featuredGallery, testimonials, faqs, settings, bookingSettings, pendingBookings] = await Promise.all([
    getGallery(),
    getFeaturedGallery(),
    getTestimonialsForSite(), // null = never saved (or KV error): the site shows built-in reviews
    getFAQs(),
    getSiteSettings(),
    // Strict read: null = KV error, so the admin turns off saving instead of showing it empty
    bookingEnabled
      ? getBookingSettingsForWrite().catch((err: unknown) => {
          console.error('Admin: could not load booking settings', err);
          return null;
        })
      : Promise.resolve({}),
    // Only the badge count; the Bookings tab loads its own data.
    bookingEnabled
      ? countPending().catch((err: unknown) => {
          console.error('Admin: could not count pending bookings', err);
          return 0;
        })
      : Promise.resolve(0),
  ]);

  return (
    <AdminDashboard
      gallery={gallery}
      featuredGallery={featuredGallery}
      testimonials={testimonials ?? []}
      testimonialsSaved={testimonials !== null}
      faqs={faqs}
      settings={settings}
      bookingSettings={bookingSettings ?? {}}
      bookingSettingsLoadFailed={bookingSettings === null}
      pendingBookings={pendingBookings}
      openBookingId={bookingEnabled ? bookingId : null}
      platform={features.platform}
      ownerFlags={features.owner}
    />
  );
}
