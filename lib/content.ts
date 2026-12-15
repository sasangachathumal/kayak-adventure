import { getEnv } from './cf';
import type { GalleryItem, Testimonial, FAQItem, SiteSettings } from './types';
import type { BookingSettings } from './bookings/types';
import { resolveOwnerFlags, type OwnerFlags, type StoredOwnerFlags } from './flags';

const GALLERY_KEY = 'gallery';
const FEATURED_GALLERY_KEY = 'featured_gallery';
const TESTIMONIALS_KEY = 'testimonials';
const FAQS_KEY = 'faqs';
const SETTINGS_KEY = 'settings';
// Admin-only (prices, message templates). Never read by public pages.
const BOOKING_SETTINGS_KEY = 'booking_settings';
// Owner's feature switches (lib/flags.ts). Platform features are Worker variables, not KV.
const FEATURE_FLAGS_KEY = 'feature_flags';

export const DEFAULT_FAQS: FAQItem[] = [
  {
    id: 'faq-1',
    question: 'Do I need any previous kayaking experience?',
    answer:
      'No experience is necessary! Our tours are designed to be beginner-friendly. Our professional guides provide a full safety briefing and basic paddling instructions on the shore before we launch into the water.',
  },
  {
    id: 'faq-2',
    question: 'What should I wear and bring with me?',
    answer:
      "We recommend light, quick-dry clothing, swimwear or shorts, and water sandals. Don't forget sunscreen, a hat, sunglasses, and a waterproof camera or phone pouch. We provide safety life jackets and dry bags for your belongings.",
  },
  {
    id: 'faq-3',
    question: 'Is there an age limit for the mangrove kayak tours?',
    answer:
      'Our tours are suitable for participants aged 6 and up. Children must be accompanied by an adult. For safety reasons, every participant must wear a properly fitted life jacket (provided by us) while on the water.',
  },
  {
    id: 'faq-4',
    question: 'How long does the tour typically last?',
    answer:
      'Our Rathgama mangrove kayaking tours typically last 1 to 3 hours (customizable based on your preference). This runs at a relaxed, leisurely pace, allowing plenty of time to explore narrow mangrove canals, spot wildlife, and take pictures.',
  },
  {
    id: 'faq-5',
    question: 'What happens in case of bad weather?',
    answer:
      'A light tropical drizzle won\'t stop the tour—in fact, paddling under the rain can be a magical experience in the mangroves! However, in the event of heavy downpours, high winds, or lightning, we will postpone or reschedule the tour for your safety.',
  },
  {
    id: 'faq-6',
    question: 'What is the group size for a tour?',
    answer:
      'Our standard group size is 1 to 12 people. For groups larger than 12 participants, please confirm and book early so we can arrange additional guides and equipment for your group.',
  },
  {
    id: 'faq-7',
    question: 'What languages do the guides speak?',
    answer:
      'Our guides speak English and Sinhala, ensuring clear instructions, safety briefings, and local storytelling throughout your tour.',
  },
];

export const DEFAULT_SETTINGS: SiteSettings = {
  announcement: {
    enabled: false,
    text: 'Early Bird Special: 15% off sunrise tours this week!',
    linkText: 'Contact Us',
    linkUrl: '/contact',
  },
  // Real business contact details. Single source of fallback values for the whole site.
  whatsappNumber: '+94761122261',
  phoneNumber: '+94 76 112 2261',
  email: 'hello@kayakadventure.lk',
  operatingHours: '6:00 AM – 6:30 PM (Daily)',
  tourPricingNotice: 'Starting from $25 / person',
};

// ---- low-level KV access ----
// A stored value of `null` means the key was never saved. A saved empty list `[]`
// is a deliberate choice by the owner and must be kept as empty.

async function getKV(): Promise<KVNamespace> {
  const env = await getEnv();
  if (!env?.kayak_CMS_KV) throw new Error('KV binding kayak_CMS_KV is not available');
  return env.kayak_CMS_KV;
}

/** Strict read: throws if KV is unavailable or the read fails; null = never saved. */
async function readStrict<T>(key: string): Promise<T | null> {
  const kv = await getKV();
  return (await kv.get(key, 'json')) as T | null;
}

/** Lenient read for rendering: null = never saved OR KV error (logged). Never throws. */
async function readOrNull<T>(key: string): Promise<T | null> {
  try {
    return await readStrict<T>(key);
  } catch (err) {
    console.error(`KV read failed for "${key}"`, err);
    return null;
  }
}

async function write(key: string, value: unknown): Promise<void> {
  const kv = await getKV();
  await kv.put(key, JSON.stringify(value));
}

// ---- reads for rendering (public pages & admin page). Never throw. ----

export async function getGallery(): Promise<GalleryItem[]> {
  return (await readOrNull<GalleryItem[]>(GALLERY_KEY)) ?? [];
}

/** Never saved or KV error → []. The home page then shows only its built-in featured photos. */
export async function getFeaturedGallery(): Promise<GalleryItem[]> {
  return (await readOrNull<GalleryItem[]>(FEATURED_GALLERY_KEY)) ?? [];
}

/** null = never saved or KV error → the home page shows its built-in testimonials. */
export async function getTestimonialsForSite(): Promise<Testimonial[] | null> {
  return readOrNull<Testimonial[]>(TESTIMONIALS_KEY);
}

/** Never saved or KV error → DEFAULT_FAQS. A saved empty list stays empty. */
export async function getFAQs(): Promise<FAQItem[]> {
  return (await readOrNull<FAQItem[]>(FAQS_KEY)) ?? DEFAULT_FAQS;
}

export async function getSiteSettings(): Promise<SiteSettings> {
  const settings = await readOrNull<SiteSettings>(SETTINGS_KEY);
  return settings ? { ...DEFAULT_SETTINGS, ...settings } : DEFAULT_SETTINGS;
}

/** Owner's feature switches. Never saved or KV error → each switch's default (on). */
export async function getOwnerFlags(): Promise<OwnerFlags> {
  return resolveOwnerFlags(await readOrNull<StoredOwnerFlags>(FEATURE_FLAGS_KEY));
}

// ---- strict reads for admin writes (read-modify-write) ----
// These throw on a KV error so a failed read can never be mistaken for an empty
// list and written back over the real data.

export async function getGalleryForWrite(): Promise<GalleryItem[]> {
  return (await readStrict<GalleryItem[]>(GALLERY_KEY)) ?? [];
}

export async function getFeaturedGalleryForWrite(): Promise<GalleryItem[]> {
  return (await readStrict<GalleryItem[]>(FEATURED_GALLERY_KEY)) ?? [];
}

export async function getTestimonialsForWrite(): Promise<Testimonial[]> {
  return (await readStrict<Testimonial[]>(TESTIMONIALS_KEY)) ?? [];
}

/** Never saved → DEFAULT_FAQS, so the owner's first edit starts from the defaults. */
export async function getFAQsForWrite(): Promise<FAQItem[]> {
  return (await readStrict<FAQItem[]>(FAQS_KEY)) ?? DEFAULT_FAQS;
}

/**
 * Admin-only booking settings. Never saved → {}. Throws on a KV error: the admin's Save
 * replaces the whole object, so a failed read must never be shown (and saved) as empty.
 */
export async function getBookingSettingsForWrite(): Promise<BookingSettings> {
  return (await readStrict<BookingSettings>(BOOKING_SETTINGS_KEY)) ?? {};
}

export async function getOwnerFlagsForWrite(): Promise<StoredOwnerFlags> {
  return (await readStrict<StoredOwnerFlags>(FEATURE_FLAGS_KEY)) ?? {};
}

export async function getSiteSettingsForWrite(): Promise<SiteSettings> {
  const settings = await readStrict<SiteSettings>(SETTINGS_KEY);
  return settings ? { ...DEFAULT_SETTINGS, ...settings } : DEFAULT_SETTINGS;
}

// ---- writes (used by protected admin routes) ----
export async function saveGallery(list: GalleryItem[]): Promise<void> {
  await write(GALLERY_KEY, list);
}

export async function saveFeaturedGallery(list: GalleryItem[]): Promise<void> {
  await write(FEATURED_GALLERY_KEY, list);
}

export async function saveTestimonials(list: Testimonial[]): Promise<void> {
  await write(TESTIMONIALS_KEY, list);
}

export async function saveFAQs(list: FAQItem[]): Promise<void> {
  await write(FAQS_KEY, list);
}

export async function saveSiteSettings(settings: SiteSettings): Promise<void> {
  await write(SETTINGS_KEY, settings);
}

export async function saveBookingSettings(settings: BookingSettings): Promise<void> {
  await write(BOOKING_SETTINGS_KEY, settings);
}

export async function saveOwnerFlags(flags: StoredOwnerFlags): Promise<void> {
  await write(FEATURE_FLAGS_KEY, flags);
}

export function getContactLinks(settings?: Partial<SiteSettings>) {
  const whatsappNumber = settings?.whatsappNumber || DEFAULT_SETTINGS.whatsappNumber!;
  const phoneNumber = settings?.phoneNumber || DEFAULT_SETTINGS.phoneNumber!;
  const email = settings?.email || DEFAULT_SETTINGS.email!;
  const operatingHours = settings?.operatingHours || DEFAULT_SETTINGS.operatingHours!;
  const tourPricingNotice = settings?.tourPricingNotice || DEFAULT_SETTINGS.tourPricingNotice!;

  // If a saved value has no usable digits (e.g. "N/A"), fall back to the defaults
  // rather than to separate hard-coded numbers.
  const waDigits =
    whatsappNumber.replace(/\D/g, '') || DEFAULT_SETTINGS.whatsappNumber!.replace(/\D/g, '');
  const waUrl = `https://wa.me/${waDigits}?text=Hello!`;

  const telDigits =
    phoneNumber.replace(/[^\d+]/g, '') || DEFAULT_SETTINGS.phoneNumber!.replace(/[^\d+]/g, '');
  const telUrl = `tel:${telDigits}`;

  const mailtoUrl = `mailto:${email}`;

  return {
    whatsappNumber,
    waDigits,   // for wa.me links with a custom prefilled message
    phoneNumber,
    email,
    operatingHours,
    tourPricingNotice,
    waUrl,
    telUrl,
    mailtoUrl,
  };
}
