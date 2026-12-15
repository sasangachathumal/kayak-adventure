// Booking types (docs/booking-feature.md §4–§5). Pure: safe to import from client components.

export const BOOKING_STATUSES = ['pending', 'confirmed', 'declined', 'cancelled', 'completed', 'no_show'] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export const TERMINAL_STATUSES: readonly BookingStatus[] = ['declined', 'cancelled', 'completed', 'no_show'];

export const TIME_WINDOWS = ['sunrise', 'morning', 'afternoon', 'sunset', 'flexible'] as const;
export type TimeWindow = (typeof TIME_WINDOWS)[number];

export const TIME_WINDOW_LABELS: Record<TimeWindow, string> = {
  sunrise: 'Sunrise',
  morning: 'Morning',
  afternoon: 'Afternoon',
  sunset: 'Sunset',
  flexible: 'Flexible',
};

/** Turnstile `action` set by the booking form's widget and required by the server check. */
export const TURNSTILE_BOOKING_ACTION = 'booking';

export const CURRENCIES = ['LKR', 'USD', 'AUD', 'RUB'] as const;
export type Currency = (typeof CURRENCIES)[number];
export const DEFAULT_CURRENCY: Currency = 'LKR';

/** Status-changing actions (resend_email and delete are handled separately). */
export const BOOKING_ACTIONS = [
  'confirm',
  'decline',
  'reschedule',
  'cancel',
  'complete',
  'no_show',
] as const;
export type BookingAction = (typeof BOOKING_ACTIONS)[number];

export const BOOKING_EVENT_TYPES = [
  'created',
  'confirmed',
  'declined',
  'cancelled',
  'rescheduled',
  'completed',
  'no_show',
  'email_sent',
  'email_failed',
  'link_reissued',
] as const;
export type BookingEventType = (typeof BOOKING_EVENT_TYPES)[number];

export type BookingActor = 'customer' | 'owner' | 'system';

export type Booking = {
  id: string;
  ref: string;
  status: BookingStatus;
  tourDate: string;              // YYYY-MM-DD, Asia/Colombo
  timeWindow: TimeWindow;
  adults: number;
  children: number;
  name: string;
  email: string;
  whatsapp: string | null;
  phone: string | null;
  country: string;
  notes: string | null;
  confirmedTime: string | null;  // HH:MM
  durationMinutes: number | null;
  priceAmountCents: number | null;
  priceCurrency: Currency | null;
  ownerMessage: string | null;
  rescheduled: boolean;
  createdAt: number;             // ms since epoch
  updatedAt: number;
};

/** A validated new request, as stored by createBooking(). */
export type NewBooking = Pick<
  Booking,
  'tourDate' | 'timeWindow' | 'adults' | 'children' | 'name' | 'email' | 'whatsapp' | 'phone' | 'country' | 'notes'
>;

/** Fields an owner action may set besides the status (see repo.transition()). */
export type BookingChanges = Partial<
  Pick<
    Booking,
    'tourDate' | 'confirmedTime' | 'durationMinutes' | 'priceAmountCents' | 'priceCurrency' | 'ownerMessage' | 'rescheduled'
  >
>;

/**
 * What the customer's manage page and API show (docs/booking-feature.md §6): no contact
 * details, notes or internal ids, since anyone holding the link can see it.
 */
export type ManageView = Pick<
  Booking,
  | 'ref'
  | 'status'
  | 'tourDate'
  | 'timeWindow'
  | 'adults'
  | 'children'
  | 'confirmedTime'
  | 'durationMinutes'
  | 'priceAmountCents'
  | 'priceCurrency'
  | 'ownerMessage'
  | 'rescheduled'
> & {
  canCancel: boolean;
  /** The owner has turned off online cancelling (owner switch `customerCancel`). */
  cancelOff: boolean;
};

/** A reusable text the owner picks in the admin action form (placeholders: see lib/bookings/suggest.ts). */
export type MessageTemplate = { id: string; title: string; body: string };

/** Admin-only booking settings (KV key `booking_settings`; never sent to public pages). */
export type BookingSettings = {
  /** Suggested price on confirm: adults × adultCents + children × childCents. null = not set. */
  pricing?: { currency: Currency; adultCents: number | null; childCents: number | null };
  /** Confirm / reschedule message to the customer. */
  messageTemplates?: MessageTemplate[];
  /** Decline / cancel reason. */
  reasonTemplates?: MessageTemplate[];
  /** A message template pre-filled when confirming a booking without a message. */
  defaultMessageTemplateId?: string;
};

export type BookingEvent = {
  id: number;
  bookingId: string;
  type: BookingEventType;
  actor: BookingActor;
  data: Record<string, unknown> | null;
  createdAt: number;
};
