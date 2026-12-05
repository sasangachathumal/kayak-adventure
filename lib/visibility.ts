import type { FAQItem, GalleryItem, Testimonial } from './types';

// What each home-page section actually displays. Shared by the public home page
// and the admin tabs, so the admin's "hidden on the website" note always matches
// the site. Safe to import from client components.

export const isVisibleFaq = (faq: FAQItem) => !faq.hidden;

export const isVisibleTestimonial = (t: Testimonial) => !t.hidden;

/** The featured preview only renders images; videos are skipped. */
export const isVisibleFeaturedItem = (item: GalleryItem) => !item.hidden && item.type === 'image';
