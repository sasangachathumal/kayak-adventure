'use client';

import * as React from 'react';
import {
  CalendarDays,
  CheckCircle2,
  Clock,
  Globe,
  Loader2,
  Mail,
  MessageCircle,
  Phone,
  StickyNote,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import ConfirmDeleteModal from './ConfirmDeleteModal';
import { RescheduledBadge, StatusBadge } from './BookingCard';
import {
  CURRENCIES,
  DEFAULT_CURRENCY,
  TIME_WINDOW_LABELS,
  type Booking,
  type BookingAction,
  type BookingEvent,
  type Currency,
} from '@/lib/bookings/types';
import { availableActions, isTourDayOrLater } from '@/lib/bookings/transitions';
import { DURATION_OPTIONS, OWNER_MESSAGE_MAX, REASON_MAX, bookingDateRange } from '@/lib/bookings/validation';
import {
  formatDuration,
  formatPrice,
  formatTourDate,
  guestsLabel,
  priceInputValue,
  waDigits,
} from '@/lib/bookings/format';
import { countryName } from '@/lib/countries';

// Booking details, owner actions and history (docs/booking-feature.md §4, §7).

type ShowFeedback = (type: 'success' | 'error', message: string) => void;

const ACTION_LABELS: Record<BookingAction, string> = {
  confirm: 'Confirm',
  decline: 'Decline',
  reschedule: 'Reschedule',
  cancel: 'Cancel booking',
  complete: 'Mark completed',
  no_show: 'Mark no-show',
};

const ACTION_DONE: Record<BookingAction, string> = {
  confirm: 'Booking confirmed.',
  decline: 'Booking declined.',
  reschedule: 'Booking rescheduled.',
  cancel: 'Booking cancelled.',
  complete: 'Marked as completed.',
  no_show: 'Marked as no-show.',
};

const ACTION_BUTTON: Record<BookingAction, string> = {
  confirm: 'bg-brand hover:bg-brand-hover text-white border-transparent',
  reschedule: 'bg-white hover:bg-zinc-50 text-zinc-800 border-zinc-200',
  complete: 'bg-emerald-600 hover:bg-emerald-700 text-white border-transparent',
  no_show: 'bg-white hover:bg-zinc-50 text-zinc-800 border-zinc-200',
  decline: 'bg-white hover:bg-red-50 text-red-700 border-red-200',
  cancel: 'bg-white hover:bg-red-50 text-red-700 border-red-200',
};

const EVENT_LABELS: Record<string, string> = {
  created: 'Request received',
  confirmed: 'Confirmed',
  declined: 'Declined',
  cancelled: 'Cancelled',
  rescheduled: 'Rescheduled',
  completed: 'Marked completed',
  no_show: 'Marked no-show',
  email_sent: 'Email sent',
  email_failed: 'Email failed',
};

function formatEventTime(ms: number): string {
  return new Date(ms).toLocaleString('en-GB', {
    timeZone: 'Asia/Colombo',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function eventDetail(e: BookingEvent): string | null {
  const d = e.data ?? {};
  if (typeof d.reason === 'string') return `Reason: ${d.reason}`;
  if (e.type === 'confirmed' && typeof d.time === 'string') {
    const parts = [d.time];
    if (typeof d.durationMinutes === 'number') parts.push(formatDuration(d.durationMinutes));
    if (typeof d.priceAmountCents === 'number' && typeof d.priceCurrency === 'string') {
      parts.push(formatPrice(d.priceAmountCents, d.priceCurrency));
    }
    return parts.join(' · ');
  }
  if (e.type === 'rescheduled') {
    const from = d.from as { date?: string; time?: string | null } | undefined;
    const to = d.to as { date?: string; time?: string | null } | undefined;
    if (from?.date && to?.date) {
      return `${formatTourDate(from.date)} ${from.time ?? ''} → ${formatTourDate(to.date)} ${to.time ?? ''}`.replace(/\s+/g, ' ');
    }
  }
  return null;
}

const inputClass =
  'w-full bg-zinc-50 border border-zinc-200 rounded-xl px-3.5 py-2.5 text-base sm:text-sm text-zinc-900 placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-brand focus:border-transparent transition-all';
const labelClass = 'block text-xs font-semibold text-zinc-500 tracking-wider mb-1.5';

// ─── Action form ───────────────────────────────────────────────────────────────

type ActionFields = Record<string, string | number>;

function ActionForm({
  booking,
  action,
  busy,
  error,
  onSubmit,
  onCancel,
}: {
  booking: Booking;
  action: BookingAction;
  busy: boolean;
  error: string;
  onSubmit: (fields: ActionFields) => void;
  onCancel: () => void;
}) {
  const [tourDate, setTourDate] = React.useState(booking.tourDate);
  const [time, setTime] = React.useState(booking.confirmedTime ?? '');
  const [duration, setDuration] = React.useState(String(booking.durationMinutes ?? ''));
  const [price, setPrice] = React.useState(priceInputValue(booking.priceAmountCents));
  const [currency, setCurrency] = React.useState<Currency>(booking.priceCurrency ?? DEFAULT_CURRENCY);
  const [message, setMessage] = React.useState(booking.ownerMessage ?? '');
  const [reason, setReason] = React.useState('');

  const needsDetails = action === 'confirm' || action === 'reschedule';
  const needsReason = action === 'decline' || action === 'cancel';
  const destructive = needsReason;
  const range = bookingDateRange();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (needsDetails) {
      onSubmit({
        ...(action === 'reschedule' ? { tourDate } : {}),
        confirmedTime: time,
        durationMinutes: Number(duration),
        priceAmount: price,
        priceCurrency: currency,
        ownerMessage: message,
      });
    } else if (needsReason) {
      onSubmit({ reason });
    } else {
      onSubmit({});
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3.5 rounded-2xl border border-zinc-200 bg-zinc-50/60 p-4">
      <div className="text-sm font-semibold text-zinc-900">{ACTION_LABELS[action]}</div>

      {action === 'reschedule' && (
        <div>
          <label className={labelClass} htmlFor="bk-date">New date *</label>
          <input
            id="bk-date"
            type="date"
            min={range.min}
            max={range.max}
            value={tourDate}
            onChange={(e) => setTourDate(e.target.value)}
            required
            className={inputClass}
          />
        </div>
      )}

      {needsDetails && (
        <>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelClass} htmlFor="bk-time">Start time *</label>
              <input id="bk-time" type="time" value={time} onChange={(e) => setTime(e.target.value)} required className={inputClass} />
            </div>
            <div>
              <label className={labelClass} htmlFor="bk-duration">Tour length *</label>
              <select
                id="bk-duration"
                value={duration}
                onChange={(e) => setDuration(e.target.value)}
                required
                className={inputClass}
              >
                <option value="" disabled>Choose…</option>
                {DURATION_OPTIONS.map((m) => (
                  <option key={m} value={m}>{formatDuration(m)}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-[1fr_110px] gap-3">
            <div>
              <label className={labelClass} htmlFor="bk-price">Total price *</label>
              <input
                id="bk-price"
                type="text"
                inputMode="decimal"
                placeholder="e.g. 15000"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                required
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="bk-currency">Currency</label>
              <select
                id="bk-currency"
                value={currency}
                onChange={(e) => setCurrency(e.target.value as Currency)}
                className={inputClass}
              >
                {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className={labelClass} htmlFor="bk-message">Message to the customer</label>
            <textarea
              id="bk-message"
              rows={3}
              maxLength={OWNER_MESSAGE_MAX}
              placeholder="e.g. where to meet, what to bring"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className={inputClass}
            />
          </div>
        </>
      )}

      {needsReason && (
        <div>
          <label className={labelClass} htmlFor="bk-reason">Reason (optional)</label>
          <textarea
            id="bk-reason"
            rows={2}
            maxLength={REASON_MAX}
            placeholder={action === 'cancel' ? 'e.g. bad weather' : 'e.g. fully booked that day'}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className={inputClass}
          />
        </div>
      )}

      {!needsDetails && !needsReason && (
        <p className="text-xs text-zinc-600">
          {action === 'complete' ? 'Mark this tour as completed?' : 'Mark that the customer didn’t show up?'}
        </p>
      )}

      <p className="text-[11px] text-zinc-400">No email is sent yet; customer emails come in a later step.</p>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl px-3.5 py-2.5" role="alert">
          {error}
        </div>
      )}

      <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          disabled={busy}
          className="px-4 py-2.5 rounded-xl border border-zinc-200 bg-white text-xs sm:text-sm font-medium text-zinc-600 hover:bg-zinc-50 transition-colors cursor-pointer disabled:opacity-50 min-h-10.5"
        >
          Back
        </button>
        <button
          type="submit"
          disabled={busy}
          className={`flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl text-white text-xs sm:text-sm font-medium transition-colors shadow-sm cursor-pointer disabled:opacity-50 min-h-10.5 ${
            destructive ? 'bg-red-600 hover:bg-red-700' : 'bg-brand hover:bg-brand-hover'
          }`}
        >
          {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
          {ACTION_LABELS[action]}
        </button>
      </div>
    </form>
  );
}

// ─── Details ───────────────────────────────────────────────────────────────────

type DetailState = { key: string; booking: Booking | null; events: BookingEvent[]; error: string | null };

function BookingDetails({
  bookingId,
  onClose,
  onChanged,
  showFeedback,
}: {
  bookingId: string;
  onClose: () => void;
  onChanged: () => void;
  showFeedback: ShowFeedback;
}) {
  const [reload, setReload] = React.useState(0);
  const [state, setState] = React.useState<DetailState | null>(null);
  const [action, setAction] = React.useState<BookingAction | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [actionError, setActionError] = React.useState('');
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);

  const key = `${bookingId}|${reload}`;
  const loading = state?.key !== key;

  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/admin/bookings/${encodeURIComponent(bookingId)}`, { cache: 'no-store' });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          booking?: Booking;
          events?: BookingEvent[];
          error?: string;
        };
        if (cancelled) return;
        if (!res.ok || !data.booking) throw new Error(data.error || 'Could not load the booking.');
        setState({ key, booking: data.booking, events: data.events ?? [], error: null });
      } catch (err: unknown) {
        if (!cancelled) {
          setState({ key, booking: null, events: [], error: err instanceof Error ? err.message : 'Could not load the booking.' });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [bookingId, key]);

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy && !deleting && !confirmDelete) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, deleting, confirmDelete, onClose]);

  const booking = state?.booking ?? null;

  async function runAction(fields: ActionFields) {
    if (!booking || !action) return;
    setBusy(true);
    setActionError('');
    try {
      const res = await fetch(`/api/admin/bookings/${encodeURIComponent(booking.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, expectedStatus: booking.status, ...fields }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (res.status === 409 || res.status === 404) {
        showFeedback('error', data.error || 'This booking was already updated.');
        setAction(null);
        setReload((n) => n + 1);
        onChanged();
        return;
      }
      if (!res.ok || !data.ok) {
        setActionError(data.error || 'Could not update the booking.');
        return;
      }
      showFeedback('success', ACTION_DONE[action]);
      setAction(null);
      setReload((n) => n + 1);
      onChanged();
    } catch {
      setActionError('Could not reach the server. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  async function runDelete() {
    if (!booking) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/admin/bookings/${encodeURIComponent(booking.id)}`, { method: 'DELETE' });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok && res.status !== 404) throw new Error(data.error || 'Delete failed');
      showFeedback('success', `Booking ${booking.ref} deleted.`);
      setConfirmDelete(false);
      onChanged();
      onClose();
    } catch (err: unknown) {
      showFeedback('error', err instanceof Error ? err.message : 'Delete failed');
    } finally {
      setDeleting(false);
    }
  }

  const actions = booking ? availableActions(booking) : [];
  const waitingForDay = booking?.status === 'confirmed' && !isTourDayOrLater(booking.tourDate);
  const wa = booking?.whatsapp ? `https://wa.me/${waDigits(booking.whatsapp)}?text=${encodeURIComponent(`Hi ${booking.name}, this is Kayak Adventure about your booking ${booking.ref}.`)}` : null;
  const phone = booking?.phone ?? booking?.whatsapp ?? null;

  return (
    <div
      className="relative w-full max-w-2xl bg-white rounded-2xl sm:rounded-3xl border border-zinc-200 shadow-2xl p-4 sm:p-7 max-h-[90dvh] overflow-y-auto animate-in zoom-in-95 duration-200"
      role="dialog"
      aria-modal="true"
      aria-label="Booking details"
    >
      <button
        onClick={onClose}
        disabled={busy || deleting}
        className="absolute top-3.5 right-3.5 sm:top-4 sm:right-4 p-2 rounded-full text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 transition-colors cursor-pointer disabled:opacity-50 min-h-9.5 min-w-9.5 flex items-center justify-center"
        aria-label="Close dialog"
      >
        <X className="w-4 h-4" />
      </button>

      {loading && !booking ? (
        <div className="flex justify-center py-16">
          <Loader2 className="w-6 h-6 text-zinc-400 animate-spin" />
        </div>
      ) : !booking ? (
        <div className="py-12 text-center">
          <p className="text-sm font-medium text-red-700">{state?.error}</p>
        </div>
      ) : (
        <div className={`space-y-6 ${loading ? 'opacity-60' : ''}`}>
          {/* Header */}
          <div className="pr-10">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono text-base sm:text-lg font-bold text-zinc-900 tracking-wider">{booking.ref}</span>
              <StatusBadge status={booking.status} />
              {booking.rescheduled && booking.status === 'confirmed' && <RescheduledBadge />}
            </div>
            <h3 className="font-serif text-xl sm:text-2xl font-medium text-zinc-900 mt-1">{booking.name}</h3>
            <p className="text-xs text-zinc-400 mt-0.5">Requested {formatEventTime(booking.createdAt)}</p>
          </div>

          {/* Details */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
            <Detail icon={CalendarDays} label="Date" value={formatTourDate(booking.tourDate)} />
            <Detail
              icon={Clock}
              label={booking.confirmedTime ? 'Start time' : 'Preferred time'}
              value={
                booking.confirmedTime
                  ? `${booking.confirmedTime}${booking.durationMinutes ? ` · ${formatDuration(booking.durationMinutes)}` : ''} (asked: ${TIME_WINDOW_LABELS[booking.timeWindow]})`
                  : TIME_WINDOW_LABELS[booking.timeWindow]
              }
            />
            <Detail icon={Users} label="Guests" value={guestsLabel(booking.adults, booking.children)} />
            <Detail icon={Globe} label="Country" value={countryName(booking.country)} />
            {booking.priceAmountCents !== null && booking.priceCurrency && (
              <Detail icon={CheckCircle2} label="Price (pay on arrival)" value={formatPrice(booking.priceAmountCents, booking.priceCurrency)} />
            )}
            <Detail icon={Mail} label="Email" value={booking.email} />
            {booking.whatsapp && <Detail icon={MessageCircle} label="WhatsApp" value={booking.whatsapp} />}
            {booking.phone && <Detail icon={Phone} label="Phone" value={booking.phone} />}
          </div>

          {booking.notes && (
            <div className="rounded-2xl bg-zinc-50 border border-zinc-200 p-4">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-500 tracking-wider mb-1.5">
                <StickyNote className="w-3.5 h-3.5" /> Customer notes
              </div>
              <p className="text-sm text-zinc-800 whitespace-pre-wrap wrap-break-word">{booking.notes}</p>
            </div>
          )}

          {booking.ownerMessage && (
            <div className="rounded-2xl bg-brand/5 border border-brand/20 p-4">
              <div className="text-xs font-semibold text-zinc-500 tracking-wider mb-1.5">Your message to the customer</div>
              <p className="text-sm text-zinc-800 whitespace-pre-wrap wrap-break-word">{booking.ownerMessage}</p>
            </div>
          )}

          {/* Contact */}
          <div className="flex flex-wrap gap-2">
            {wa && (
              <a href={wa} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition-colors">
                <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
              </a>
            )}
            {phone && (
              <a href={`tel:${phone}`} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold bg-zinc-100 hover:bg-zinc-200 text-zinc-800 transition-colors">
                <Phone className="w-3.5 h-3.5" /> Call
              </a>
            )}
            <a href={`mailto:${booking.email}?subject=${encodeURIComponent(`Your Kayak Adventure booking ${booking.ref}`)}`} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold bg-zinc-100 hover:bg-zinc-200 text-zinc-800 transition-colors">
              <Mail className="w-3.5 h-3.5" /> Email
            </a>
          </div>

          {/* Actions */}
          {action ? (
            <ActionForm
              key={action}
              booking={booking}
              action={action}
              busy={busy}
              error={actionError}
              onSubmit={runAction}
              onCancel={() => {
                setAction(null);
                setActionError('');
              }}
            />
          ) : (
            (actions.length > 0 || waitingForDay) && (
              <div className="space-y-2">
                <div className="flex flex-wrap gap-2">
                  {actions.map((a) => (
                    <button
                      key={a}
                      onClick={() => {
                        setActionError('');
                        setAction(a);
                      }}
                      disabled={loading}
                      className={`px-4 py-2 rounded-xl border text-xs sm:text-sm font-medium transition-colors cursor-pointer disabled:opacity-50 min-h-10 ${ACTION_BUTTON[a]}`}
                    >
                      {ACTION_LABELS[a]}
                    </button>
                  ))}
                </div>
                {waitingForDay && (
                  <p className="text-[11px] text-zinc-400">“Mark completed” and “Mark no-show” appear from the tour date.</p>
                )}
              </div>
            )
          )}

          {/* History */}
          <div>
            <div className="text-xs font-semibold text-zinc-500 tracking-wider mb-3">History</div>
            <ol className="relative border-l border-zinc-200 ml-1.5 space-y-3">
              {state?.events.map((e) => {
                const detail = eventDetail(e);
                return (
                  <li key={e.id} className="ml-4">
                    <span className="absolute -left-1.25 mt-1.5 w-2.5 h-2.5 rounded-full bg-brand/70 border-2 border-white" />
                    <div className="text-xs sm:text-sm text-zinc-800">
                      <span className="font-semibold">{EVENT_LABELS[e.type] ?? e.type}</span>
                      <span className="text-zinc-400"> · {e.actor} · {formatEventTime(e.createdAt)}</span>
                    </div>
                    {detail && <div className="text-xs text-zinc-500 mt-0.5 wrap-break-word">{detail}</div>}
                  </li>
                );
              })}
            </ol>
          </div>

          {/* Delete */}
          <div className="pt-4 border-t border-zinc-100 flex justify-end">
            <button
              onClick={() => setConfirmDelete(true)}
              disabled={busy || deleting}
              className="px-3 py-1.5 rounded-xl text-xs font-medium text-zinc-400 hover:text-red-500 hover:bg-red-50 flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 min-h-8.5"
            >
              <Trash2 className="w-3.5 h-3.5" /> Delete booking
            </button>
          </div>
        </div>
      )}

      <ConfirmDeleteModal
        isOpen={confirmDelete}
        description={`Delete booking ${booking?.ref ?? ''} and its history? This can't be undone.`}
        isDeleting={deleting}
        onConfirm={runDelete}
        onCancel={() => setConfirmDelete(false)}
      />
    </div>
  );
}

function Detail({ icon: Icon, label, value }: { icon: React.ComponentType<{ className?: string }>; label: string; value: string }) {
  return (
    <div className="flex items-start gap-2.5 min-w-0">
      <Icon className="w-4 h-4 text-brand shrink-0 mt-0.5" />
      <div className="min-w-0">
        <div className="text-[11px] font-semibold text-zinc-400 tracking-wider uppercase">{label}</div>
        <div className="text-zinc-800 wrap-break-word">{value}</div>
      </div>
    </div>
  );
}

// ─── Modal shell ───────────────────────────────────────────────────────────────

interface BookingDetailModalProps {
  bookingId: string | null;
  onClose: () => void;
  /** Called after any change (action or delete), so the list can reload */
  onChanged: () => void;
  showFeedback: ShowFeedback;
}

export default function BookingDetailModal({ bookingId, onClose, onChanged, showFeedback }: BookingDetailModalProps) {
  if (!bookingId) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-zinc-950/40 backdrop-blur-xs animate-in fade-in duration-200">
      <BookingDetails
        key={bookingId}
        bookingId={bookingId}
        onClose={onClose}
        onChanged={onChanged}
        showFeedback={showFeedback}
      />
    </div>
  );
}
