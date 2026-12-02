import { redirect } from 'next/navigation';
import { isAuthed } from '@/lib/auth';
import {
  getGallery,
  getFeaturedGallery,
  getTestimonialsForSite,
  getFAQs,
  getSiteSettings,
} from '@/lib/content';
import AdminDashboard from './AdminDashboard';

export const dynamic = 'force-dynamic';

export default async function AdminPage() {
  const authed = await isAuthed();
  if (!authed) {
    redirect('/admin/login');
  }

  const [gallery, featuredGallery, testimonials, faqs, settings] = await Promise.all([
    getGallery(),
    getFeaturedGallery(),
    getTestimonialsForSite(), // null = never saved (or KV error): the site shows built-in reviews
    getFAQs(),
    getSiteSettings(),
  ]);

  return (
    <AdminDashboard
      gallery={gallery}
      featuredGallery={featuredGallery}
      testimonials={testimonials ?? []}
      testimonialsSaved={testimonials !== null}
      faqs={faqs}
      settings={settings}
    />
  );
}
