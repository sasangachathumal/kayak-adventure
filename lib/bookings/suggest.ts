// Helpers for the admin action form: message-template placeholders (and, from step E2,
// the suggested price). Pure: safe to import from client components.

/** Placeholders a template may use; filled in when the owner picks the template. */
export const TEMPLATE_PLACEHOLDERS = [
  { key: '{name}', label: "Customer's first name" },
  { key: '{date}', label: 'Tour date, e.g. Fri, 12 Dec 2026' },
  { key: '{time}', label: 'Start time you enter' },
  { key: '{guests}', label: 'e.g. 2 adults, 1 child' },
  { key: '{ref}', label: 'Booking reference' },
] as const;
