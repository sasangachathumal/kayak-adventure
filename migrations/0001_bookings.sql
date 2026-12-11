-- Bookings (docs/booking-feature.md §5).
-- Migrations run in CI before the code deploys, so keep every migration additive:
-- never drop or rename a column the running code still uses.

CREATE TABLE bookings (
  id                 TEXT PRIMARY KEY,
  ref                TEXT NOT NULL UNIQUE,
  status             TEXT NOT NULL
                     CHECK (status IN ('pending', 'confirmed', 'declined', 'cancelled', 'completed', 'no_show')),
  tour_date          TEXT NOT NULL,                 -- YYYY-MM-DD, Asia/Colombo
  time_window        TEXT NOT NULL
                     CHECK (time_window IN ('sunrise', 'morning', 'afternoon', 'sunset', 'flexible')),
  adults             INTEGER NOT NULL CHECK (adults >= 1),
  children           INTEGER NOT NULL DEFAULT 0 CHECK (children >= 0),
  name               TEXT NOT NULL,
  email              TEXT NOT NULL,
  whatsapp           TEXT,
  phone              TEXT,
  country            TEXT NOT NULL,
  notes              TEXT,
  confirmed_time     TEXT,                          -- HH:MM, set on confirm / reschedule
  duration_minutes   INTEGER,
  price_amount_cents INTEGER,                       -- minor units
  price_currency     TEXT CHECK (price_currency IN ('LKR', 'USD', 'AUD', 'RUB')),
  owner_message      TEXT,
  rescheduled        INTEGER NOT NULL DEFAULT 0,
  manage_token_hash  TEXT NOT NULL UNIQUE,          -- SHA-256 (base64url) of the manage token; the raw token is never stored
  created_at         INTEGER NOT NULL,              -- ms since epoch
  updated_at         INTEGER NOT NULL
);

CREATE INDEX idx_bookings_status_date ON bookings (status, tour_date);
CREATE INDEX idx_bookings_date ON bookings (tour_date);

CREATE TABLE booking_events (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  booking_id TEXT NOT NULL REFERENCES bookings (id) ON DELETE CASCADE,
  -- type and actor are checked in code (lib/bookings/types.ts), not with CHECK, so new event
  -- types (e.g. Phase 2 WhatsApp) don't need a table rebuild.
  type       TEXT NOT NULL,
  actor      TEXT NOT NULL,
  data       TEXT,                                  -- JSON
  created_at INTEGER NOT NULL
);

CREATE INDEX idx_booking_events_booking ON booking_events (booking_id, created_at);
