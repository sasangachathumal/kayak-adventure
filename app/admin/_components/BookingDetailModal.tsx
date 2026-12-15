'use client';

import * as React from 'react';
import {
  AlertTriangle,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Globe,
  Link2,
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
import DateCalendar from '@/components/shared/DateCalendar';
import { RescheduledBadge, StatusBadge } from './BookingCard';
import {
  CURRENCIES,
  DEFAULT_CURRENCY,
  TIME_WINDOW_LABELS,
  type Booking,
  type BookingAction,
  type BookingEvent,
  type BookingSettings,
  type Currency,
  type MessageTemplate,
} from '@/lib/bookings/types';
import { availableActions, isTourDayOrLater } from '@/lib/bookings/transitions';
import {
  DURATION_OPTIONS,
  OWNER_MESSAGE_MAX,
  REASON_MAX,
  bookingDateRange,
  parsePriceToCents,
} from '@/lib/bookings/validation';
import { fillTemplate, suggestPrice, type TemplateValues } from '@/lib/bookings/suggest';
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
  link_reissued: 'New customer link created',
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

// ─── Customer link ─────────────────────────────────────────────────────────────

/**
 * Creates a new manage link for the owner to send (only the hash is stored, so the old link
 * can't be shown again). Asks first, because the customer's current link stops working.
 */
function CustomerLink({ bookingId, onCreated }: { bookingId: string; onCreated: () => void }) {
  const [confirming, setConfirming] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState('');
  const [link, setLink] = React.useState<string | null>(null);
  const [copied, setCopied] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const copiedTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  React.useEffect(() => () => {
    if (copiedTimer.current) clearTimeout(copiedTimer.current);
  }, []);

  async function create() {
    setBusy(true);
    setError('');
    try {
      const res = await fetch(`/api/admin/bookings/${encodeURIComponent(bookingId)}/manage-link`, { method: 'POST' });
      const data = (await res.json().catch(() => ({}))) as { manageUrl?: string; error?: string };
      if (!res.ok || !data.manageUrl) throw new Error(data.error || 'Could not create the link.');
      setLink(data.manageUrl);
      setCopied(false);
      setConfirming(false);
      onCreated();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not create the link.');
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      if (copiedTimer.current) clearTimeout(copiedTimer.current);
      copiedTimer.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      inputRef.current?.select(); // no clipboard access: select it for a manual copy
    }
  }

  return (
    <div className="rounded-2xl border border-zinc-200 p-4 space-y-3">
      <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-500 tracking-wider">
        <Link2 className="w-3.5 h-3.5" /> Customer link
      </div>

      {link ? (
        <>
          <div className="flex gap-2">
            <input
              ref={inputRef}
              readOnly
              value={link}
              onFocus={(e) => e.currentTarget.select()}
              aria-label="New customer link"
              className="min-w-0 flex-1 bg-zinc-50 border border-zinc-200 rounded-xl px-3 py-2 text-xs sm:text-sm text-zinc-800 font-mono"
            />
            <button
              type="button"
              onClick={copy}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-brand hover:bg-brand-hover text-white transition-colors cursor-pointer shrink-0"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
          <p className="text-[11px] text-zinc-500">
            Send it to the customer. It&apos;s shown only now, and the old link no longer works. Keep it private: anyone
            with this link can see and cancel the booking.
          </p>
        </>
      ) : confirming ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 space-y-3">
          <p className="flex items-start gap-2 text-xs sm:text-sm text-amber-800">
            <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>
              This creates a new link, and the customer&apos;s current link <strong>stops working</strong>. Send them the
              new one.
            </span>
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={create}
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white transition-colors cursor-pointer disabled:opacity-50"
            >
              {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Create new link
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirming(false);
                setError('');
              }}
              disabled={busy}
              className="px-3.5 py-2 rounded-xl text-xs font-medium border border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50 transition-colors cursor-pointer disabled:opacity-50"
            >
              Keep current link
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border border-zinc-200 bg-white text-zinc-800 hover:bg-zinc-50 transition-colors cursor-pointer"
          >
            <Link2 className="w-3.5 h-3.5" /> Get a link for the customer
          </button>
          <span className="text-[11px] text-zinc-400">For a customer who lost their link: they can check or cancel the booking with it.</span>
        </div>
      )}

      {error && <p className="text-xs font-medium text-red-700">{error}</p>}
    </div>
  );
}

// ─── Action form ───────────────────────────────────────────────────────────────

type ActionFields = Record<string, string | number>;

/** The template the message was last filled from, and the text it produced. */
type FilledFrom = { templateId: string; text: string } | null;

function ActionForm({
  booking,
  action,
  bookingSettings,
  busy,
  error,
  onSubmit,
  onCancel,
}: {
  booking: Booking;
  action: BookingAction;
  bookingSettings: BookingSettings;
  busy: boolean;
  error: string;
  onSubmit: (fields: ActionFields) => void;
  onCancel: () => void;
}) {
  const needsDetails = action === 'confirm' || action === 'reschedule';
  const needsReason = action === 'decline' || action === 'cancel';
  const destructive = needsReason;
  const range = bookingDateRange();

  const messageTemplates = bookingSettings.messageTemplates ?? [];
  const reasonTemplates = bookingSettings.reasonTemplates ?? [];
  const suggestion = suggestPrice(bookingSettings.pricing, booking.adults, booking.children);

  const templateValues = (over: { tourDate?: string; time?: string } = {}): TemplateValues => ({
    name: booking.name,
    tourDate: over.tourDate ?? booking.tourDate,
    time: over.time ?? booking.confirmedTime ?? '',
    adults: booking.adults,
    children: booking.children,
    ref: booking.ref,
  });

  // Initial values: a confirm without a price/message gets the suggestion and the default template.
  const [initial] = React.useState(() => {
    const usePriceSuggestion = action === 'confirm' && booking.priceAmountCents === null && suggestion !== null;
    const defaultTemplate =
      action === 'confirm' && !booking.ownerMessage
        ? messageTemplates.find((t) => t.id === bookingSettings.defaultMessageTemplateId)
        : undefined;
    const filled = defaultTemplate ? fillTemplate(defaultTemplate.body, templateValues()) : null;
    return {
      price: usePriceSuggestion ? priceInputValue(suggestion.cents) : priceInputValue(booking.priceAmountCents),
      currency: usePriceSuggestion ? suggestion.currency : (booking.priceCurrency ?? DEFAULT_CURRENCY),
      message: filled ?? booking.ownerMessage ?? '',
      filledFrom: defaultTemplate && filled ? { templateId: defaultTemplate.id, text: filled } : null,
    };
  });

  const [tourDate, setTourDate] = React.useState(booking.tourDate);
  const [time, setTime] = React.useState(booking.confirmedTime ?? '');
  const [duration, setDuration] = React.useState(String(booking.durationMinutes ?? ''));
  const [price, setPrice] = React.useState(initial.price);
  const [currency, setCurrency] = React.useState<Currency>(initial.currency);
  const [message, setMessage] = React.useState(initial.message);
  const [filledFrom, setFilledFrom] = React.useState<FilledFrom>(initial.filledFrom);
  const [reason, setReason] = React.useState('');

  function applyMessageTemplate(id: string, over: { tourDate?: string; time?: string } = {}) {
    const template = messageTemplates.find((t) => t.id === id);
    if (!template) return;
    const text = fillTemplate(template.body, templateValues({ tourDate, time, ...over }));
    setMessage(text);
    setFilledFrom({ templateId: id, text });
  }

  /** Date/time changed: re-fill the message if it's still exactly what a template produced. */
  function refillMessage(over: { tourDate?: string; time?: string }) {
    if (filledFrom && message === filledFrom.text) applyMessageTemplate(filledFrom.templateId, over);
  }

  function applyReasonTemplate(id: string) {
    const template = reasonTemplates.find((t) => t.id === id);
    if (template) setReason(fillTemplate(template.body, templateValues()));
  }

  const typedCents = parsePriceToCents(price);
  const differsFromSuggestion = suggestion !== null && (typedCents !== suggestion.cents || currency !== suggestion.currency);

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
          <DateCalendar
            id="bk-date"
            label="New date"
            min={range.min}
            max={range.max}
            value={tourDate}
            onChange={(v) => {
              setTourDate(v);
              refillMessage({ tourDate: v });
            }}
          />
        </div>
      )}

      {needsDetails && (
        <>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelClass} htmlFor="bk-time">Start time *</label>
              <input
                id="bk-time"
                type="time"
                value={time}
                onChange={(e) => {
                  setTime(e.target.value);
                  refillMessage({ time: e.target.value });
                }}
                required
                className={inputClass}
              />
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
          {suggestion ? (
            <div className="-mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-500">
              <span>Suggested: {suggestion.breakdown}</span>
              {differsFromSuggestion && (
                <button
                  type="button"
                  onClick={() => {
                    setPrice(priceInputValue(suggestion.cents));
                    setCurrency(suggestion.currency);
                  }}
                  className="font-semibold text-brand hover:text-brand-hover cursor-pointer"
                >
                  Use
                </button>
              )}
            </div>
          ) : (
            !bookingSettings.pricing && (
              <p className="-mt-1.5 text-xs text-zinc-400">
                Tip: set adult and child prices in Settings → Booking settings to get a suggested price.
              </p>
            )
          )}
          <div>
            <label className={labelClass} htmlFor="bk-message">Message to the customer</label>
            <TemplatePicker label="message" templates={messageTemplates} onPick={(id) => applyMessageTemplate(id)} />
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
          <TemplatePicker label="reason" templates={reasonTemplates} onPick={applyReasonTemplate} />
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

/** "Use a template…" select; picking fills the text field, which stays editable. */
function TemplatePicker({
  label,
  templates,
  onPick,
}: {
  label: 'message' | 'reason';
  templates: MessageTemplate[];
  onPick: (id: string) => void;
}) {
  if (templates.length === 0) {
    return (
      <p className="text-xs text-zinc-400 mb-1.5">
        Tip: add {label} templates in Settings → Booking settings.
      </p>
    );
  }
  return (
    <select
      aria-label={`Use a ${label} template`}
      value=""
      onChange={(e) => {
        if (e.target.value) onPick(e.target.value);
      }}
      className={`${inputClass} mb-2`}
    >
      <option value="">Use a template…</option>
      {templates.map((t) => (
        <option key={t.id} value={t.id}>{t.title}</option>
      ))}
    </select>
  );
}

// ─── Details ───────────────────────────────────────────────────────────────────

type DetailState = { key: string; booking: Booking | null; events: BookingEvent[]; error: string | null };

function BookingDetails({
  bookingId,
  bookingSettings,
  onClose,
  onChanged,
  showFeedback,
}: {
  bookingId: string;
  bookingSettings: BookingSettings;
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

          {/* Customer link (pending / confirmed only) */}
          {(booking.status === 'pending' || booking.status === 'confirmed') && (
            <CustomerLink key={booking.id} bookingId={booking.id} onCreated={() => setReload((n) => n + 1)} />
          )}

          {/* Actions */}
          {action ? (
            <ActionForm
              key={action}
              booking={booking}
              action={action}
              bookingSettings={bookingSettings}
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
  /** Suggested prices and templates for the action forms */
  bookingSettings: BookingSettings;
  onClose: () => void;
  /** Called after any change (action or delete), so the list can reload */
  onChanged: () => void;
  showFeedback: ShowFeedback;
}

export default function BookingDetailModal({ bookingId, bookingSettings, onClose, onChanged, showFeedback }: BookingDetailModalProps) {
  if (!bookingId) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-zinc-950/40 backdrop-blur-xs animate-in fade-in duration-200">
      <BookingDetails
        key={bookingId}
        bookingId={bookingId}
        bookingSettings={bookingSettings}
        onClose={onClose}
        onChanged={onChanged}
        showFeedback={showFeedback}
      />
    </div>
  );
}
