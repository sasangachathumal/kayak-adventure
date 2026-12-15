import { getEnv } from '../cf';
import { TRANSITIONS } from './transitions';
import { hashManageToken, isManageTokenFormat } from './tokens';
import type {
  Booking,
  BookingAction,
  BookingActor,
  BookingChanges,
  BookingEvent,
  BookingEventType,
  BookingStatus,
  Currency,
  NewBooking,
  TimeWindow,
} from './types';

// D1 access for bookings (docs/booking-feature.md §3, §5). The only module that talks to
// the kayak_adventure_db binding. Server-only: never import this from client components.

type BookingRow = {
  id: string;
  ref: string;
  status: BookingStatus;
  tour_date: string;
  time_window: TimeWindow;
  adults: number;
  children: number;
  name: string;
  email: string;
  whatsapp: string | null;
  phone: string | null;
  country: string;
  notes: string | null;
  confirmed_time: string | null;
  duration_minutes: number | null;
  price_amount_cents: number | null;
  price_currency: Currency | null;
  owner_message: string | null;
  rescheduled: number;
  manage_token_hash: string;
  created_at: number;
  updated_at: number;
};

type EventRow = {
  id: number;
  booking_id: string;
  type: BookingEventType;
  actor: BookingActor;
  data: string | null;
  created_at: number;
};

// The manage token hash is deliberately not mapped: it never leaves the repo.
function toBooking(row: BookingRow): Booking {
  return {
    id: row.id,
    ref: row.ref,
    status: row.status,
    tourDate: row.tour_date,
    timeWindow: row.time_window,
    adults: row.adults,
    children: row.children,
    name: row.name,
    email: row.email,
    whatsapp: row.whatsapp,
    phone: row.phone,
    country: row.country,
    notes: row.notes,
    confirmedTime: row.confirmed_time,
    durationMinutes: row.duration_minutes,
    priceAmountCents: row.price_amount_cents,
    priceCurrency: row.price_currency,
    ownerMessage: row.owner_message,
    rescheduled: row.rescheduled === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toEvent(row: EventRow): BookingEvent {
  let data: Record<string, unknown> | null = null;
  if (row.data) {
    try {
      data = JSON.parse(row.data) as Record<string, unknown>;
    } catch {
      data = null;
    }
  }
  return {
    id: row.id,
    bookingId: row.booking_id,
    type: row.type,
    actor: row.actor,
    data,
    createdAt: row.created_at,
  };
}

async function db(): Promise<D1Database> {
  return (await getEnv()).kayak_adventure_db;
}

function eventStatement(
  d1: D1Database,
  bookingId: string,
  type: BookingEventType,
  actor: BookingActor,
  data: Record<string, unknown> | null | undefined,
  createdAt: number,
): D1PreparedStatement {
  return d1
    .prepare('INSERT INTO booking_events (booking_id, type, actor, data, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(bookingId, type, actor, data ? JSON.stringify(data) : null, createdAt);
}

// ---- References ----

// No 0/O, 1/I/L, so a ref read out over the phone can't be mistaken.
const REF_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const REF_LENGTH = 6;

/** A short human reference such as `KA-7F3K9Q`. */
export function generateRef(): string {
  let out = '';
  // Rejection sampling keeps every character equally likely.
  const limit = 256 - (256 % REF_ALPHABET.length);
  while (out.length < REF_LENGTH) {
    const bytes = crypto.getRandomValues(new Uint8Array(REF_LENGTH * 2));
    for (const b of bytes) {
      if (b < limit) out += REF_ALPHABET[b % REF_ALPHABET.length];
      if (out.length === REF_LENGTH) break;
    }
  }
  return `KA-${out}`;
}

function isRefCollision(err: unknown): boolean {
  return err instanceof Error && err.message.includes('UNIQUE constraint failed: bookings.ref');
}

// ---- Reads ----

export async function getBookingById(id: string): Promise<Booking | null> {
  const row = await (await db()).prepare('SELECT * FROM bookings WHERE id = ?').bind(id).first<BookingRow>();
  return row ? toBooking(row) : null;
}

/** Looks a booking up by the SHA-256 hash of its manage token (the raw token is never stored). */
export async function getBookingByTokenHash(tokenHash: string): Promise<Booking | null> {
  const row = await (await db())
    .prepare('SELECT * FROM bookings WHERE manage_token_hash = ?')
    .bind(tokenHash)
    .first<BookingRow>();
  return row ? toBooking(row) : null;
}

/** Looks a booking up from the raw token in a customer's manage link. Malformed tokens skip the query. */
export async function getBookingByManageToken(token: unknown): Promise<Booking | null> {
  if (!isManageTokenFormat(token)) return null;
  return getBookingByTokenHash(await hashManageToken(token));
}

/** A booking's history, oldest first. */
export async function listEvents(bookingId: string): Promise<BookingEvent[]> {
  const { results } = await (await db())
    .prepare('SELECT * FROM booking_events WHERE booking_id = ? ORDER BY created_at, id')
    .bind(bookingId)
    .all<EventRow>();
  return results.map(toEvent);
}

/** Admin list filters (docs/booking-feature.md §7). Dates compare as YYYY-MM-DD in Sri Lanka time. */
export const BOOKING_FILTERS = ['pending', 'upcoming', 'past', 'all'] as const;
export type BookingFilter = (typeof BOOKING_FILTERS)[number];

type SortKey = { sql: string; value: (row: BookingRow) => string | number };

const KEY_TOUR_DATE: SortKey = { sql: 'tour_date', value: (r) => r.tour_date };
const KEY_CREATED: SortKey = { sql: 'created_at', value: (r) => r.created_at };
const KEY_TIME: SortKey = { sql: "COALESCE(confirmed_time, '')", value: (r) => r.confirmed_time ?? '' };
const KEY_ID: SortKey = { sql: 'id', value: (r) => r.id };

// Every order ends with `id`, so it is total and keyset paging never repeats or skips a row
const FILTER_SQL: Record<BookingFilter, { where: string; usesToday: boolean; keys: SortKey[]; dir: 'ASC' | 'DESC' }> = {
  // Waiting for the owner, soonest tour first
  pending: { where: "status = 'pending'", usesToday: false, keys: [KEY_TOUR_DATE, KEY_CREATED, KEY_ID], dir: 'ASC' },
  // Confirmed and not yet past, soonest first
  upcoming: {
    where: "status = 'confirmed' AND tour_date >= ?",
    usesToday: true,
    keys: [KEY_TOUR_DATE, KEY_TIME, KEY_CREATED, KEY_ID],
    dir: 'ASC',
  },
  // Date passed, or already finished (completed / no-show, which can be today), latest first
  past: {
    where: "(tour_date < ? OR status IN ('completed', 'no_show'))",
    usesToday: true,
    keys: [KEY_TOUR_DATE, KEY_CREATED, KEY_ID],
    dir: 'DESC',
  },
  // Everything, newest request first
  all: { where: '1 = 1', usesToday: false, keys: [KEY_CREATED, KEY_ID], dir: 'DESC' },
};

export const BOOKINGS_PAGE_SIZE = 20;

/** Opaque Load-more cursor: the sort values of the last row on the page (base64url JSON). */
function encodeCursor(values: (string | number)[]): string {
  return btoa(JSON.stringify(values)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Returns null for a cursor that wasn't produced by this filter. */
export function decodeBookingCursor(filter: BookingFilter, cursor: string): (string | number)[] | null {
  if (cursor.length > 500) return null;
  try {
    const values: unknown = JSON.parse(atob(cursor.replace(/-/g, '+').replace(/_/g, '/')));
    const keys = FILTER_SQL[filter].keys;
    if (!Array.isArray(values) || values.length !== keys.length) return null;
    if (!values.every((v) => typeof v === 'string' || typeof v === 'number')) return null;
    return values as (string | number)[];
  } catch {
    return null;
  }
}

/**
 * One page of the admin list (keyset paging). `after` is the decoded `nextCursor` of the
 * previous page (see `decodeBookingCursor`); `nextCursor` is null when there are no more.
 * `q` matches name, email or ref (case-insensitive).
 */
export async function listBookings(opts: {
  filter: BookingFilter;
  today: string;
  q?: string;
  after?: (string | number)[] | null;
}): Promise<{ items: Booking[]; nextCursor: string | null }> {
  const { where, usesToday, keys, dir } = FILTER_SQL[opts.filter];
  const conditions = [where];
  const values: unknown[] = usesToday ? [opts.today] : [];

  const q = opts.q?.trim().slice(0, 100);
  if (q) {
    // Escape LIKE wildcards so a search for "50%" means the literal text
    const pattern = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    conditions.push("(name LIKE ? ESCAPE '\\' OR email LIKE ? ESCAPE '\\' OR ref LIKE ? ESCAPE '\\')");
    values.push(pattern, pattern, pattern);
  }

  const columns = keys.map((k) => k.sql).join(', ');
  if (opts.after) {
    // Row-value comparison: rows strictly after the previous page's last row in this order
    conditions.push(`(${columns}) ${dir === 'ASC' ? '>' : '<'} (${keys.map(() => '?').join(', ')})`);
    values.push(...opts.after);
  }

  const order = keys.map((k) => `${k.sql} ${dir}`).join(', ');
  const { results } = await (await db())
    .prepare(`SELECT * FROM bookings WHERE ${conditions.join(' AND ')} ORDER BY ${order} LIMIT ?`)
    .bind(...values, BOOKINGS_PAGE_SIZE + 1)
    .all<BookingRow>();

  const page = results.slice(0, BOOKINGS_PAGE_SIZE);
  const last = page[page.length - 1];
  return {
    items: page.map(toBooking),
    nextCursor: results.length > BOOKINGS_PAGE_SIZE && last ? encodeCursor(keys.map((k) => k.value(last))) : null,
  };
}

export async function countPending(): Promise<number> {
  const row = await (await db())
    .prepare("SELECT COUNT(*) AS n FROM bookings WHERE status = 'pending'")
    .first<{ n: number }>();
  return row?.n ?? 0;
}

// ---- Writes ----

/**
 * Inserts a validated request as `pending`, plus its `created` event, in one batch.
 * `manageTokenHash` is the hash of the token emailed to the customer.
 */
export async function createBooking(input: NewBooking, manageTokenHash: string): Promise<Booking> {
  const d1 = await db();
  const id = crypto.randomUUID();
  const now = Date.now();

  // A ref collision is very unlikely (31^6 ≈ 887M combinations), but retry a few times if it happens.
  for (let attempt = 0; ; attempt++) {
    const ref = generateRef();
    try {
      const [insert] = await d1.batch<BookingRow>([
        d1
          .prepare(
            `INSERT INTO bookings (
               id, ref, status, tour_date, time_window, adults, children, name, email,
               whatsapp, phone, country, notes, manage_token_hash, created_at, updated_at
             ) VALUES (?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             RETURNING *`,
          )
          .bind(
            id,
            ref,
            input.tourDate,
            input.timeWindow,
            input.adults,
            input.children,
            input.name,
            input.email,
            input.whatsapp,
            input.phone,
            input.country,
            input.notes,
            manageTokenHash,
            now,
            now,
          ),
        eventStatement(d1, id, 'created', 'customer', null, now),
      ]);
      return toBooking(insert.results[0]);
    } catch (err) {
      if (attempt < 4 && isRefCollision(err)) continue;
      throw err;
    }
  }
}

const CHANGE_COLUMNS: Record<keyof BookingChanges, string> = {
  tourDate: 'tour_date',
  confirmedTime: 'confirmed_time',
  durationMinutes: 'duration_minutes',
  priceAmountCents: 'price_amount_cents',
  priceCurrency: 'price_currency',
  ownerMessage: 'owner_message',
  rescheduled: 'rescheduled',
};

export type TransitionResult =
  | { ok: true; booking: Booking }
  | { ok: false; reason: 'not_found' | 'stale' };

/**
 * Runs a status-changing action as one guarded D1 batch:
 * `UPDATE … WHERE id = ? AND status IN (<allowed from-statuses>)`, then the history event,
 * which is only inserted if the update changed a row. If nothing changed, the booking is
 * missing (`not_found`) or its status moved on since it was read (`stale`, the API's 409).
 *
 * Callers validate the input and any extra rule (e.g. the customer's 24 h cutoff) first.
 * `expectedUpdatedAt` also requires the row to be unchanged since it was read, so a rule
 * checked on that read (the cutoff depends on date and time) can't be outdated by a
 * concurrent change such as a reschedule; a mismatch is `stale`.
 */
export async function transition(
  id: string,
  action: BookingAction,
  actor: BookingActor,
  changes: BookingChanges = {},
  eventData?: Record<string, unknown> | null,
  expectedUpdatedAt?: number,
): Promise<TransitionResult> {
  const d1 = await db();
  const { from, to, event } = TRANSITIONS[action];
  const now = Date.now();

  const sets = ['status = ?', 'updated_at = ?'];
  const values: unknown[] = [to, now];
  for (const key of Object.keys(changes) as (keyof BookingChanges)[]) {
    const value = changes[key];
    if (value === undefined) continue;
    sets.push(`${CHANGE_COLUMNS[key]} = ?`);
    values.push(typeof value === 'boolean' ? (value ? 1 : 0) : value);
  }
  const statusPlaceholders = from.map(() => '?').join(', ');
  const guard = expectedUpdatedAt === undefined ? '' : ' AND updated_at = ?';
  const guardValues = expectedUpdatedAt === undefined ? [] : [expectedUpdatedAt];

  const [update] = await d1.batch<BookingRow>([
    d1
      .prepare(`UPDATE bookings SET ${sets.join(', ')} WHERE id = ? AND status IN (${statusPlaceholders})${guard} RETURNING *`)
      .bind(...values, id, ...from, ...guardValues),
    // changes() is the row count of the UPDATE just above (same batch, same transaction).
    d1
      .prepare(
        `INSERT INTO booking_events (booking_id, type, actor, data, created_at)
         SELECT ?, ?, ?, ?, ? WHERE changes() = 1`,
      )
      .bind(id, event, actor, eventData ? JSON.stringify(eventData) : null, now),
  ]);

  const row = update.results[0];
  if (row) return { ok: true, booking: toBooking(row) };

  const exists = await d1.prepare('SELECT 1 AS found FROM bookings WHERE id = ?').bind(id).first();
  return { ok: false, reason: exists ? 'stale' : 'not_found' };
}

export type ReissueResult = { ok: true; booking: Booking } | { ok: false; reason: 'not_found' | 'inactive' };

/**
 * Gives a pending or confirmed booking a new manage token (the admin's "new customer link").
 * The old link stops working at once, since only the new hash is stored. Records a
 * `link_reissued` event in the same batch. Other statuses are `inactive`.
 */
export async function replaceManageToken(id: string, manageTokenHash: string): Promise<ReissueResult> {
  const d1 = await db();
  const now = Date.now();
  const [update] = await d1.batch<BookingRow>([
    d1
      .prepare(
        `UPDATE bookings SET manage_token_hash = ?, updated_at = ?
         WHERE id = ? AND status IN ('pending', 'confirmed') RETURNING *`,
      )
      .bind(manageTokenHash, now, id),
    d1
      .prepare(
        `INSERT INTO booking_events (booking_id, type, actor, data, created_at)
         SELECT ?, 'link_reissued', 'owner', NULL, ? WHERE changes() = 1`,
      )
      .bind(id, now),
  ]);

  const row = update.results[0];
  if (row) return { ok: true, booking: toBooking(row) };
  const exists = await d1.prepare('SELECT 1 AS found FROM bookings WHERE id = ?').bind(id).first();
  return { ok: false, reason: exists ? 'inactive' : 'not_found' };
}

/** Records a history event that doesn't change the status (e.g. `email_sent`, `email_failed`). */
export async function addEvent(
  bookingId: string,
  type: BookingEventType,
  actor: BookingActor,
  data?: Record<string, unknown> | null,
): Promise<void> {
  const d1 = await db();
  await eventStatement(d1, bookingId, type, actor, data, Date.now()).run();
}

/** Deletes a booking and (via ON DELETE CASCADE) its history. Returns false if it didn't exist. */
export async function deleteBooking(id: string): Promise<boolean> {
  const result = await (await db()).prepare('DELETE FROM bookings WHERE id = ?').bind(id).run();
  return result.meta.changes > 0;
}
