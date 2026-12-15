'use client';

import * as React from 'react';
import { AlertTriangle, ArrowDown, ArrowUp, CalendarCheck, Loader2, Plus, Save, Trash2 } from 'lucide-react';
import {
  CURRENCIES,
  DEFAULT_CURRENCY,
  type BookingSettings,
  type Currency,
  type MessageTemplate,
} from '@/lib/bookings/types';
import { priceInputValue } from '@/lib/bookings/format';
import { OWNER_MESSAGE_MAX, REASON_MAX } from '@/lib/bookings/validation';
import { MAX_TEMPLATES, TEMPLATE_TITLE_MAX } from '@/lib/bookings/settings-input';
import { TEMPLATE_PLACEHOLDERS } from '@/lib/bookings/suggest';

type ShowFeedback = (type: 'success' | 'error', message: string) => void;

/** Form state: prices as typed text; the server converts them to cents. */
type FormState = {
  currency: Currency;
  adult: string;
  child: string;
  messageTemplates: MessageTemplate[];
  reasonTemplates: MessageTemplate[];
  defaultMessageTemplateId: string | null;
};

function toForm(s: BookingSettings): FormState {
  return {
    currency: s.pricing?.currency ?? DEFAULT_CURRENCY,
    adult: priceInputValue(s.pricing?.adultCents ?? null),
    child: priceInputValue(s.pricing?.childCents ?? null),
    messageTemplates: s.messageTemplates ?? [],
    reasonTemplates: s.reasonTemplates ?? [],
    defaultMessageTemplateId: s.defaultMessageTemplateId ?? null,
  };
}

function toPayload(f: FormState) {
  return {
    pricing: { currency: f.currency, adult: f.adult.trim(), child: f.child.trim() },
    messageTemplates: f.messageTemplates,
    reasonTemplates: f.reasonTemplates,
    defaultMessageTemplateId: f.defaultMessageTemplateId,
  };
}

const inputClass =
  'w-full bg-zinc-50 border border-zinc-200 rounded-xl px-3.5 py-2.5 sm:px-4 text-base sm:text-sm text-zinc-900 placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-brand focus:border-transparent transition-all';
const labelClass = 'block text-xs font-semibold text-zinc-500 tracking-wider mb-1.5';
const iconButton =
  'inline-flex items-center justify-center size-9 rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 transition-colors cursor-pointer disabled:opacity-30 disabled:pointer-events-none';

interface BookingSettingsCardProps {
  bookingSettings: BookingSettings;
  setBookingSettings: React.Dispatch<React.SetStateAction<BookingSettings>>;
  /** The stored settings couldn't be read: show a warning and turn off Save, because a save
   *  replaces the whole object and would wipe the stored prices and templates. */
  loadFailed?: boolean;
  showFeedback: ShowFeedback;
}

export default function BookingSettingsCard({
  bookingSettings,
  setBookingSettings,
  loadFailed = false,
  showFeedback,
}: BookingSettingsCardProps) {
  const [form, setForm] = React.useState<FormState>(() => toForm(bookingSettings));
  const [saving, setSaving] = React.useState(false);

  const hasChanges = React.useMemo(
    () => JSON.stringify(toPayload(form)) !== JSON.stringify(toPayload(toForm(bookingSettings))),
    [form, bookingSettings],
  );

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((f) => ({ ...f, [key]: value }));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!hasChanges || saving || loadFailed) return;
    setSaving(true);
    try {
      const res = await fetch('/api/admin/booking-settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(toPayload(form)),
      });
      const data = (await res.json().catch(() => ({}))) as { bookingSettings?: BookingSettings; error?: string };
      if (!res.ok || !data.bookingSettings) throw new Error(data.error || 'Failed to save booking settings');
      setBookingSettings(data.bookingSettings);
      setForm(toForm(data.bookingSettings)); // the server trims text
      showFeedback('success', 'Booking settings saved.');
    } catch (err: unknown) {
      showFeedback('error', err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} className="bg-white rounded-2xl sm:rounded-3xl border border-zinc-200 shadow-sm p-4 sm:p-6 md:p-8">
      <div className="flex items-center gap-3 mb-5 sm:mb-6">
        <div className="w-10 h-10 rounded-2xl bg-sky-50 text-sky-600 border border-sky-200/60 flex items-center justify-center shrink-0">
          <CalendarCheck className="w-5 h-5" />
        </div>
        <div>
          <h2 className="font-serif text-lg sm:text-2xl text-zinc-900 font-medium leading-snug">
            Booking <span className="italic">Settings</span>
          </h2>
          <p className="text-xs sm:text-sm text-zinc-500">Only used in the admin. Not shown on the website.</p>
        </div>
      </div>

      {loadFailed && (
        <div role="alert" className="flex items-start gap-2.5 mb-5 sm:mb-6 rounded-xl border border-amber-200 bg-amber-50 p-3 sm:p-4 text-xs sm:text-sm text-amber-800">
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
          <p>
            Your booking settings couldn&apos;t be loaded, so saving is turned off to keep your stored prices and
            templates safe. Reload the page to try again.
          </p>
        </div>
      )}

      <div className="space-y-7 sm:space-y-8">
        {/* Suggested price */}
        <section className="space-y-3">
          <div>
            <h3 className="text-sm font-semibold text-zinc-900">Suggested price</h3>
            <p className="text-xs sm:text-sm text-zinc-500 mt-0.5">
              Pre-fills the total price when you confirm a booking: adults × adult price + children × child price. You can
              still change it for each booking. Leave empty to not suggest a price.
            </p>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-[1fr_1fr_120px] gap-3">
            <div>
              <label className={labelClass} htmlFor="bs-adult">Price per adult</label>
              <input
                id="bs-adult"
                type="text"
                inputMode="decimal"
                placeholder="e.g. 5000"
                value={form.adult}
                onChange={(e) => set('adult', e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="bs-child">Price per child</label>
              <input
                id="bs-child"
                type="text"
                inputMode="decimal"
                placeholder="e.g. 2500"
                value={form.child}
                onChange={(e) => set('child', e.target.value)}
                className={inputClass}
              />
            </div>
            <div className="col-span-2 sm:col-span-1">
              <label className={labelClass} htmlFor="bs-currency">Currency</label>
              <select
                id="bs-currency"
                value={form.currency}
                onChange={(e) => set('currency', e.target.value as Currency)}
                className={inputClass}
              >
                {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
          </div>
        </section>

        {/* Placeholder legend */}
        <section className="rounded-xl bg-zinc-50 border border-zinc-200/70 p-3.5 sm:p-4">
          <div className="text-xs font-semibold text-zinc-500 tracking-wider mb-2">Placeholders you can use in templates</div>
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5 text-xs sm:text-sm text-zinc-600">
            {TEMPLATE_PLACEHOLDERS.map((p) => (
              <li key={p.key}>
                <code className="font-mono text-zinc-900 bg-white border border-zinc-200 rounded px-1.5 py-0.5 mr-1.5">{p.key}</code>
                {p.label}
              </li>
            ))}
          </ul>
        </section>

        <TemplateList
          idPrefix="msg"
          title="Message templates"
          description="Pick one when you confirm or reschedule a booking; you can still edit the text. The default one is filled in automatically when you confirm."
          bodyMax={OWNER_MESSAGE_MAX}
          bodyPlaceholder="e.g. Hi {name}, see you on {date} at {time} at the Rathgama jetty. Bring sunscreen and a hat!"
          list={form.messageTemplates}
          onChange={(list) => set('messageTemplates', list)}
          defaultId={form.defaultMessageTemplateId}
          onDefaultChange={(id) => set('defaultMessageTemplateId', id)}
        />

        <TemplateList
          idPrefix="reason"
          title="Reason templates"
          description="Pick one when you decline or cancel a booking; you can still edit the text."
          bodyMax={REASON_MAX}
          bodyPlaceholder="e.g. Sorry {name}, we're fully booked on {date}."
          list={form.reasonTemplates}
          onChange={(list) => set('reasonTemplates', list)}
        />
      </div>

      <div className="flex items-center justify-end pt-6">
        <button
          type="submit"
          disabled={!hasChanges || saving || loadFailed}
          className="w-full sm:w-auto flex items-center justify-center gap-2 bg-brand hover:bg-brand-hover text-white font-medium text-sm px-8 py-3 rounded-xl transition-all shadow-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed min-h-11 whitespace-nowrap"
        >
          {saving ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" /> Saving…
            </>
          ) : (
            <>
              <Save className="w-4 h-4" /> Save booking settings
            </>
          )}
        </button>
      </div>
    </form>
  );
}

function TemplateList({
  idPrefix,
  title,
  description,
  bodyMax,
  bodyPlaceholder,
  list,
  onChange,
  defaultId,
  onDefaultChange,
}: {
  idPrefix: string;
  title: string;
  description: string;
  bodyMax: number;
  bodyPlaceholder: string;
  list: MessageTemplate[];
  onChange: (list: MessageTemplate[]) => void;
  /** Only for message templates */
  defaultId?: string | null;
  onDefaultChange?: (id: string | null) => void;
}) {
  const update = (id: string, patch: Partial<MessageTemplate>) =>
    onChange(list.map((t) => (t.id === id ? { ...t, ...patch } : t)));

  const move = (index: number, delta: -1 | 1) => {
    const next = [...list];
    const [item] = next.splice(index, 1);
    next.splice(index + delta, 0, item);
    onChange(next);
  };

  const remove = (id: string) => {
    onChange(list.filter((t) => t.id !== id));
    if (onDefaultChange && defaultId === id) onDefaultChange(null);
  };

  const add = () => onChange([...list, { id: crypto.randomUUID(), title: '', body: '' }]);

  return (
    <section className="space-y-3">
      <div>
        <h3 className="text-sm font-semibold text-zinc-900">{title}</h3>
        <p className="text-xs sm:text-sm text-zinc-500 mt-0.5">{description}</p>
      </div>

      {list.length === 0 && (
        <p className="text-sm text-zinc-400 italic">No templates yet.</p>
      )}

      <ul className="space-y-3">
        {list.map((t, i) => (
          <li key={t.id} className="rounded-xl border border-zinc-200 p-3 sm:p-4 space-y-3">
            <div className="flex items-end gap-2">
              <div className="flex-1 min-w-0">
                <label className={labelClass} htmlFor={`${idPrefix}-title-${t.id}`}>Title</label>
                <input
                  id={`${idPrefix}-title-${t.id}`}
                  type="text"
                  maxLength={TEMPLATE_TITLE_MAX}
                  placeholder="e.g. Standard confirmation"
                  value={t.title}
                  onChange={(e) => update(t.id, { title: e.target.value })}
                  required
                  className={inputClass}
                />
              </div>
              <div className="flex items-center shrink-0 pb-0.5">
                <button type="button" className={iconButton} onClick={() => move(i, -1)} disabled={i === 0} aria-label="Move up">
                  <ArrowUp className="size-4" />
                </button>
                <button type="button" className={iconButton} onClick={() => move(i, 1)} disabled={i === list.length - 1} aria-label="Move down">
                  <ArrowDown className="size-4" />
                </button>
                <button
                  type="button"
                  className={`${iconButton} hover:bg-red-50 hover:text-red-600`}
                  onClick={() => remove(t.id)}
                  aria-label="Delete template"
                >
                  <Trash2 className="size-4" />
                </button>
              </div>
            </div>
            <div>
              <label className={labelClass} htmlFor={`${idPrefix}-body-${t.id}`}>Text</label>
              <textarea
                id={`${idPrefix}-body-${t.id}`}
                rows={3}
                maxLength={bodyMax}
                placeholder={bodyPlaceholder}
                value={t.body}
                onChange={(e) => update(t.id, { body: e.target.value })}
                required
                className={inputClass}
              />
            </div>
            {onDefaultChange && (
              <label className="flex items-center gap-2 text-sm text-zinc-700 cursor-pointer w-fit">
                <input
                  type="checkbox"
                  checked={defaultId === t.id}
                  onChange={(e) => onDefaultChange(e.target.checked ? t.id : null)}
                  className="size-4 accent-brand cursor-pointer"
                />
                Fill in by default when confirming
              </label>
            )}
          </li>
        ))}
      </ul>

      <button
        type="button"
        onClick={add}
        disabled={list.length >= MAX_TEMPLATES}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-brand hover:text-brand-hover px-3 py-2 -ml-3 rounded-lg hover:bg-brand/5 transition-colors cursor-pointer disabled:opacity-40 disabled:pointer-events-none"
      >
        <Plus className="size-4" /> Add template
        {list.length >= MAX_TEMPLATES && <span className="text-zinc-400 font-normal">(max {MAX_TEMPLATES})</span>}
      </button>
    </section>
  );
}
