"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { CalendarDays, Check, CheckCircle2, Copy, Link2, Minus, Plus, Users } from "lucide-react";
import Section from "../shared/Section";
import Reveal from "../shared/Reveal";
import DateCalendar from "../shared/DateCalendar";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { getContactLinks } from "@/lib/content";
import { COUNTRIES } from "@/lib/countries";
import type { SiteSettings } from "@/lib/types";
import { TIME_WINDOWS, TIME_WINDOW_LABELS, TURNSTILE_BOOKING_ACTION, type TimeWindow } from "@/lib/bookings/types";
import { formatTourDate, guestsLabel } from "@/lib/bookings/format";
import {
  LARGE_GROUP_SIZE,
  MAX_PEOPLE,
  NOTES_MAX,
  validateBookingRequest,
  type BookingField,
  type FieldErrors,
} from "@/lib/bookings/validation";

// ─── Turnstile (explicit rendering) ────────────────────────────────────────────
type TurnstileApi = {
  render: (el: HTMLElement, options: Record<string, unknown>) => string;
  reset: (widgetId?: string) => void;
  remove: (widgetId: string) => void;
};
declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}
const TURNSTILE_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

// One load shared by every mount; cleared on failure so the next visit retries.
let turnstileLoad: Promise<TurnstileApi> | null = null;

function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (turnstileLoad) return turnstileLoad;
  turnstileLoad = new Promise<TurnstileApi>((resolve, reject) => {
    // Drop any earlier tag (e.g. one that failed) and start a fresh download
    document.querySelector(`script[src="${TURNSTILE_SRC}"]`)?.remove();
    const script = document.createElement("script");
    script.src = TURNSTILE_SRC;
    script.async = true;
    const fail = () => {
      script.remove();
      turnstileLoad = null;
      reject(new Error("Turnstile failed to load"));
    };
    script.addEventListener("load", () => (window.turnstile ? resolve(window.turnstile) : fail()));
    script.addEventListener("error", fail);
    document.head.appendChild(script);
  });
  return turnstileLoad;
}

// ─── Helpers ───────────────────────────────────────────────────────────────────
type FormValues = {
  tourDate: string;
  timeWindow: TimeWindow | "";
  adults: number;
  children: number;
  name: string;
  email: string;
  whatsapp: string;
  phone: string;
  country: string;
  notes: string;
};

const INITIAL: FormValues = {
  tourDate: "",
  timeWindow: "",
  adults: 1,
  children: 0,
  name: "",
  email: "",
  whatsapp: "",
  phone: "",
  country: "",
  notes: "",
};

// Order used to focus the first field with an error
const FIELD_ORDER: BookingField[] = [
  "tourDate", "timeWindow", "adults", "children", "name", "email", "whatsapp", "phone", "contact", "country", "notes",
];

const inputClass =
  "w-full h-12 rounded-xl border border-zinc-200 bg-white px-4 font-sans text-[15px] text-zinc-800 placeholder:text-zinc-400 transition-colors focus:outline-none focus:border-brand focus:ring-3 focus:ring-brand/20 aria-invalid:border-red-400 aria-invalid:ring-red-400/15";

function Field({
  id,
  label,
  hint,
  error,
  optional,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  optional?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="font-sans text-[11px] font-bold tracking-[0.2em] text-zinc-500 uppercase">
        {label}
        {optional && <span className="ml-2 normal-case tracking-normal font-medium text-zinc-400">(optional)</span>}
      </label>
      {children}
      {hint && !error && <p className="font-sans text-[12.5px] text-zinc-500 leading-snug">{hint}</p>}
      {error && (
        <p id={`${id}-error`} className="font-sans text-[12.5px] text-red-600 leading-snug" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

function Stepper({
  id,
  label,
  value,
  min,
  max,
  onChange,
  error,
}: {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (n: number) => void;
  error?: string;
}) {
  return (
    <Field id={id} label={label} error={error}>
      <div className="flex items-center h-12 rounded-xl border border-zinc-200 bg-white px-1.5 w-full">
        <button
          type="button"
          onClick={() => onChange(Math.max(min, value - 1))}
          disabled={value <= min}
          aria-label={`Fewer ${label.toLowerCase()}`}
          className="flex items-center justify-center size-9 rounded-lg text-zinc-600 hover:bg-zinc-100 disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
        >
          <Minus className="size-4" />
        </button>
        <output id={id} aria-live="polite" className="flex-1 text-center font-sans text-[16px] font-semibold text-zinc-800">
          {value}
        </output>
        <button
          type="button"
          onClick={() => onChange(Math.min(max, value + 1))}
          disabled={value >= max}
          aria-label={`More ${label.toLowerCase()}`}
          className="flex items-center justify-center size-9 rounded-lg text-zinc-600 hover:bg-zinc-100 disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
        >
          <Plus className="size-4" />
        </button>
      </div>
    </Field>
  );
}

// ─── Component ─────────────────────────────────────────────────────────────────
interface BookingFormProps {
  settings?: SiteSettings;
  turnstileSiteKey: string;
  minDate: string;
  maxDate: string;
}

export default function BookingForm({ settings, turnstileSiteKey, minDate, maxDate }: BookingFormProps) {
  const contact = getContactLinks(settings);

  const [values, setValues] = useState<FormValues>(INITIAL);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [attempted, setAttempted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const [result, setResult] = useState<{ ref: string; manageUrl: string; values: FormValues } | null>(null);
  const [copied, setCopied] = useState(false);
  const manageInputRef = useRef<HTMLInputElement>(null);

  // Turnstile widget
  const turnstileRef = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | null>(null);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileFailed, setTurnstileFailed] = useState(false);

  useEffect(() => {
    if (result || !turnstileSiteKey) return;
    let cancelled = false;
    loadTurnstile()
      .then((ts) => {
        if (cancelled || !turnstileRef.current || widgetId.current) return;
        widgetId.current = ts.render(turnstileRef.current, {
          sitekey: turnstileSiteKey,
          action: TURNSTILE_BOOKING_ACTION,
          theme: "light",
          callback: (token: string) => {
            setTurnstileToken(token);
            setTurnstileFailed(false);
          },
          "expired-callback": () => setTurnstileToken(""),
          "error-callback": () => {
            setTurnstileToken("");
            setTurnstileFailed(true);
          },
        });
      })
      .catch(() => !cancelled && setTurnstileFailed(true));
    return () => {
      cancelled = true;
      if (widgetId.current && window.turnstile) window.turnstile.remove(widgetId.current);
      widgetId.current = null;
    };
  }, [turnstileSiteKey, result]);

  const resetTurnstile = useCallback(() => {
    setTurnstileToken("");
    if (widgetId.current && window.turnstile) window.turnstile.reset(widgetId.current);
  }, []);

  // Re-check as the customer fixes things, once they've tried to submit
  const update = <K extends keyof FormValues>(key: K, value: FormValues[K]) => {
    const next = { ...values, [key]: value };
    setValues(next);
    if (attempted) {
      const check = validateBookingRequest(next);
      setErrors(check.ok ? {} : check.errors);
    }
  };

  const totalPeople = values.adults + values.children;

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setAttempted(true);
    setFormError("");

    const check = validateBookingRequest(values);
    if (!check.ok) {
      setErrors(check.errors);
      const first = FIELD_ORDER.find((f) => check.errors[f]);
      const target = first === "contact" ? "book-whatsapp" : `book-${first}`;
      document.getElementById(target)?.focus();
      return;
    }
    setErrors({});

    if (!turnstileToken) {
      setFormError("Please complete the security check below.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...values, turnstileToken }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        ref?: string;
        manageUrl?: string;
        error?: string;
        fields?: FieldErrors;
      };
      if (res.ok && data.ok && data.ref) {
        setResult({ ref: data.ref, manageUrl: data.manageUrl ?? "", values });
        window.scrollTo({ top: document.getElementById("booking-form")?.offsetTop ?? 0, behavior: "smooth" });
        return;
      }
      if (data.fields) setErrors(data.fields);
      setFormError(data.error || "Something went wrong. Please try again, or message us on WhatsApp.");
      resetTurnstile(); // tokens are single-use
    } catch {
      setFormError("We couldn't reach the server. Check your connection and try again.");
      resetTurnstile();
    } finally {
      setSubmitting(false);
    }
  };

  // Copies the manage link; if the clipboard API is unavailable, selects it for a manual copy.
  const copyManageLink = async () => {
    if (!result?.manageUrl) return;
    try {
      await navigator.clipboard.writeText(result.manageUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      manageInputRef.current?.select();
    }
  };

  // ── Success screen ───────────────────────────────────────────────────────────
  if (result) {
    const v = result.values;
    const message = [
      "Hi! I just sent a booking request on your website.",
      `Ref: ${result.ref}`,
      `Date: ${formatTourDate(v.tourDate)}`,
      `Preferred time: ${v.timeWindow ? TIME_WINDOW_LABELS[v.timeWindow] : ""}`,
      `Guests: ${guestsLabel(v.adults, v.children)}`,
      `Name: ${v.name.trim()}`,
    ].join("\n");
    const waHandoff = `https://wa.me/${contact.waDigits}?text=${encodeURIComponent(message)}`;

    return (
      <Section id="booking-form" className="bg-[#f0efeb] py-20 sm:py-28" containerClassName="flex justify-center">
        <Reveal variant="fade-up" duration={700} className="w-full max-w-xl">
          <div className="bg-white rounded-[28px] border border-zinc-200/60 shadow-sm p-8 sm:p-10 flex flex-col items-center text-center gap-5">
            <CheckCircle2 className="size-12 text-brand" />
            <h2 className="font-serif text-[32px] sm:text-[38px] text-zinc-900 font-medium leading-tight">
              Request <span className="italic">sent.</span>
            </h2>
            <p className="font-sans text-[15px] text-zinc-600 leading-[1.7] max-w-md">
              Thank you, {v.name.trim()}. We&apos;ll check the conditions and confirm your start time and
              price on WhatsApp or by email.
            </p>

            <div className="w-full rounded-2xl bg-[#f7f6f3] border border-zinc-200/60 p-5 flex flex-col gap-3 text-left">
              <div className="flex justify-between gap-4">
                <span className="font-sans text-[11px] font-bold tracking-[0.2em] text-zinc-400 uppercase">Reference</span>
                <span className="font-sans text-[16px] font-bold text-zinc-900 tracking-wider">{result.ref}</span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="font-sans text-[11px] font-bold tracking-[0.2em] text-zinc-400 uppercase">Date</span>
                <span className="font-sans text-[14px] font-semibold text-zinc-800">
                  {formatTourDate(v.tourDate)} · {v.timeWindow ? TIME_WINDOW_LABELS[v.timeWindow] : ""}
                </span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="font-sans text-[11px] font-bold tracking-[0.2em] text-zinc-400 uppercase">Guests</span>
                <span className="font-sans text-[14px] font-semibold text-zinc-800">{guestsLabel(v.adults, v.children)}</span>
              </div>
            </div>

            {result.manageUrl && (
              <div className="w-full rounded-2xl border border-brand/25 bg-brand-light/30 p-5 flex flex-col gap-3 text-left">
                <label htmlFor="book-manage-link" className="flex items-center gap-2 font-sans text-[14px] font-semibold text-zinc-800">
                  <Link2 className="size-4 text-brand" />
                  Save this link to check or cancel your booking
                </label>
                <div className="flex flex-col min-[400px]:flex-row gap-2">
                  <input
                    id="book-manage-link"
                    ref={manageInputRef}
                    type="text"
                    readOnly
                    value={result.manageUrl}
                    onFocus={(e) => e.currentTarget.select()}
                    className="min-w-0 flex-1 h-11 rounded-xl border border-zinc-200 bg-white px-3 font-mono text-[12.5px] text-zinc-700 focus:outline-none focus:border-brand focus:ring-3 focus:ring-brand/20"
                  />
                  <button
                    type="button"
                    onClick={copyManageLink}
                    className="inline-flex items-center justify-center gap-2 h-11 px-4 rounded-xl bg-zinc-950 text-white font-sans text-[13.5px] font-medium hover:bg-brand transition-colors cursor-pointer"
                  >
                    {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
                    {copied ? "Copied" : "Copy link"}
                  </button>
                </div>
                <p className="font-sans text-[12.5px] text-zinc-500 leading-snug" aria-live="polite">
                  Keep it private: anyone with this link can see and cancel your booking.
                </p>
              </div>
            )}

            <p className="font-sans text-[13.5px] text-zinc-500 leading-relaxed max-w-md">
              Want a faster answer? Send us your request on WhatsApp too.
            </p>
            <Link href={waHandoff} target="_blank" rel="noopener noreferrer">
              <Button variant="cta" size="cta" className="bg-zinc-950 text-white hover:bg-zinc-800">
                Send on WhatsApp
              </Button>
            </Link>
            <Link href="/" className="font-sans text-[13px] text-zinc-500 underline underline-offset-4 hover:text-brand">
              Back to the home page
            </Link>
          </div>
        </Reveal>
      </Section>
    );
  }

  // ── Form ─────────────────────────────────────────────────────────────────────
  const invalid = (f: BookingField) => (errors[f] ? true : undefined);
  const describedBy = (f: BookingField) => (errors[f] ? `book-${f}-error` : undefined);

  return (
    <Section id="booking-form" className="bg-[#f0efeb] py-20 sm:py-28">
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_360px] gap-12 lg:gap-16 items-start">
        {/* ── Form card ─────────────────────────────────────────────────────── */}
        <Reveal variant="fade-up" duration={700}>
          <form
            onSubmit={onSubmit}
            noValidate
            className="bg-white rounded-[28px] border border-zinc-200/60 shadow-sm p-4 min-[400px]:p-6 sm:p-10 flex flex-col gap-8"
          >
            {/* When */}
            <fieldset className="flex flex-col gap-5">
              <legend className="flex items-center gap-2.5 font-serif text-[24px] text-zinc-900 mb-5">
                <CalendarDays className="size-5 text-brand" /> When
              </legend>
              <Field id="book-tourDate" label="Date" error={errors.tourDate}>
                <DateCalendar
                  id="book-tourDate"
                  label="Tour date"
                  min={minDate}
                  max={maxDate}
                  value={values.tourDate}
                  onChange={(v) => update("tourDate", v)}
                  invalid={invalid("tourDate")}
                  describedBy={describedBy("tourDate")}
                />
              </Field>

              <div className="flex flex-col gap-2">
                <span id="book-timeWindow-label" className="font-sans text-[11px] font-bold tracking-[0.2em] text-zinc-500 uppercase">
                  Preferred time
                </span>
                <div
                  role="radiogroup"
                  aria-labelledby="book-timeWindow-label"
                  aria-describedby={describedBy("timeWindow")}
                  className="flex flex-wrap gap-2"
                >
                  {TIME_WINDOWS.map((w, i) => (
                    <label key={w} className="cursor-pointer">
                      <input
                        id={i === 0 ? "book-timeWindow" : undefined}
                        type="radio"
                        name="timeWindow"
                        value={w}
                        checked={values.timeWindow === w}
                        onChange={() => update("timeWindow", w)}
                        className="peer sr-only"
                      />
                      <span className="inline-flex items-center h-10 px-4 rounded-full border border-zinc-200 bg-white font-sans text-[14px] text-zinc-700 transition-colors peer-checked:bg-zinc-950 peer-checked:text-white peer-checked:border-zinc-950 peer-focus-visible:ring-3 peer-focus-visible:ring-brand/30 hover:border-zinc-300">
                        {TIME_WINDOW_LABELS[w]}
                      </span>
                    </label>
                  ))}
                </div>
                <p className="font-sans text-[12.5px] text-zinc-500 leading-snug">
                  The exact start time depends on the weather and tides; we&apos;ll confirm it with you.
                </p>
                {errors.timeWindow && (
                  <p id="book-timeWindow-error" className="font-sans text-[12.5px] text-red-600" role="alert">
                    {errors.timeWindow}
                  </p>
                )}
              </div>
            </fieldset>

            {/* Who */}
            <fieldset className="flex flex-col gap-5">
              <legend className="flex items-center gap-2.5 font-serif text-[24px] text-zinc-900 mb-5">
                <Users className="size-5 text-brand" /> Who
              </legend>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <Stepper
                  id="book-adults"
                  label="Adults"
                  value={values.adults}
                  min={1}
                  max={MAX_PEOPLE - values.children}
                  onChange={(n) => update("adults", n)}
                  error={errors.adults}
                />
                <Stepper
                  id="book-children"
                  label="Children"
                  value={values.children}
                  min={0}
                  max={MAX_PEOPLE - values.adults}
                  onChange={(n) => update("children", n)}
                  error={errors.children}
                />
              </div>
              {totalPeople > LARGE_GROUP_SIZE && (
                <p className="font-sans text-[13px] text-zinc-600 bg-brand-light/40 border border-brand/20 rounded-xl px-4 py-3">
                  For groups over {LARGE_GROUP_SIZE}, we&apos;ll arrange extra guides.
                </p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <Field id="book-name" label="Full name" error={errors.name}>
                  <input
                    id="book-name"
                    type="text"
                    autoComplete="name"
                    value={values.name}
                    onChange={(e) => update("name", e.target.value)}
                    aria-invalid={invalid("name")}
                    aria-describedby={describedBy("name")}
                    className={inputClass}
                    required
                  />
                </Field>
                <Field id="book-email" label="Email" error={errors.email}>
                  <input
                    id="book-email"
                    type="email"
                    autoComplete="email"
                    inputMode="email"
                    value={values.email}
                    onChange={(e) => update("email", e.target.value)}
                    aria-invalid={invalid("email")}
                    aria-describedby={describedBy("email")}
                    className={inputClass}
                    required
                  />
                </Field>
                <Field id="book-whatsapp" label="WhatsApp number" error={errors.whatsapp}>
                  <input
                    id="book-whatsapp"
                    type="tel"
                    autoComplete="tel"
                    inputMode="tel"
                    placeholder="+44 7700 900123"
                    value={values.whatsapp}
                    onChange={(e) => update("whatsapp", e.target.value)}
                    aria-invalid={invalid("whatsapp") ?? invalid("contact")}
                    aria-describedby={describedBy("whatsapp") ?? describedBy("contact")}
                    className={inputClass}
                  />
                </Field>
                <Field id="book-phone" label="Phone (if no WhatsApp)" error={errors.phone} optional>
                  <input
                    id="book-phone"
                    type="tel"
                    autoComplete="tel"
                    inputMode="tel"
                    placeholder="+44 7700 900123"
                    value={values.phone}
                    onChange={(e) => update("phone", e.target.value)}
                    aria-invalid={invalid("phone")}
                    aria-describedby={describedBy("phone")}
                    className={inputClass}
                  />
                </Field>
              </div>
              {errors.contact ? (
                <p id="book-contact-error" className="font-sans text-[12.5px] text-red-600 -mt-2" role="alert">
                  {errors.contact}
                </p>
              ) : (
                <p className="font-sans text-[12.5px] text-zinc-500 -mt-2">
                  Give at least one number, with your country code.
                </p>
              )}

              <Field id="book-country" label="Country" error={errors.country}>
                <select
                  id="book-country"
                  autoComplete="country"
                  value={values.country}
                  onChange={(e) => update("country", e.target.value)}
                  aria-invalid={invalid("country")}
                  aria-describedby={describedBy("country")}
                  className={cn(inputClass, "appearance-none cursor-pointer", !values.country && "text-zinc-400")}
                  required
                >
                  <option value="" disabled>
                    Choose your country
                  </option>
                  {COUNTRIES.map((c) => (
                    <option key={c.code} value={c.code} className="text-zinc-800">
                      {c.name}
                    </option>
                  ))}
                </select>
              </Field>

              <Field id="book-notes" label="Notes" error={errors.notes} optional>
                <textarea
                  id="book-notes"
                  rows={4}
                  maxLength={NOTES_MAX}
                  placeholder="Anything we should know? e.g. first time kayaking, hotel pickup, special occasion"
                  value={values.notes}
                  onChange={(e) => update("notes", e.target.value)}
                  aria-invalid={invalid("notes")}
                  aria-describedby={describedBy("notes")}
                  className={cn(inputClass, "h-auto py-3 resize-y min-h-[110px]")}
                />
                <span className="font-sans text-[11.5px] text-zinc-400 self-end">
                  {values.notes.length}/{NOTES_MAX}
                </span>
              </Field>
            </fieldset>

            {/* Security check + submit */}
            <div className="flex flex-col gap-5 border-t border-zinc-100 pt-8">
              {turnstileSiteKey ? (
                <div ref={turnstileRef} className="min-h-[65px]" />
              ) : (
                <p className="font-sans text-[13px] text-red-600">
                  Online booking is unavailable right now. Please message us on WhatsApp.
                </p>
              )}
              {turnstileFailed && (
                <p className="font-sans text-[12.5px] text-red-600">
                  The security check couldn&apos;t load. Please refresh the page, or message us on WhatsApp.
                </p>
              )}

              <p className="font-sans text-[12.5px] text-zinc-500 leading-relaxed">
                We only use your details to arrange your tour and contact you about this booking. We don&apos;t
                share them with anyone. To have them deleted, message us on WhatsApp or email{" "}
                <a href={contact.mailtoUrl} className="underline underline-offset-2 hover:text-brand">
                  {contact.email}
                </a>
                .
              </p>

              {formError && (
                <p className="font-sans text-[13.5px] text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-3" role="alert">
                  {formError}
                </p>
              )}

              <Button
                type="submit"
                variant="cta"
                size="cta"
                disabled={submitting || !turnstileSiteKey}
                className="self-start bg-zinc-950 text-white hover:bg-zinc-800"
              >
                {submitting ? "Sending…" : "Send request"}
              </Button>
            </div>
          </form>
        </Reveal>

        {/* ── Side panel ────────────────────────────────────────────────────── */}
        <Reveal variant="fade-up" delay={150} duration={700}>
          <aside className="flex flex-col gap-6 lg:sticky lg:top-28">
            <div className="flex flex-col gap-4">
              <h2 className="font-serif text-[26px] text-zinc-900 font-medium">
                How it <span className="italic">works.</span>
              </h2>
              <ol className="flex flex-col gap-4">
                {[
                  ["Send your request", "Choose a date and a preferred time of day."],
                  ["We confirm with you", "We check the weather and tides, then send your start time, tour length and price on WhatsApp or by email."],
                  ["Pay on arrival", "No online payment. Meet us at the lagoon and enjoy the paddle."],
                ].map(([title, text], i) => (
                  <li key={title} className="flex gap-4">
                    <span className="flex items-center justify-center size-8 shrink-0 rounded-full bg-white border border-zinc-200/60 font-sans text-[13px] font-bold text-brand">
                      {i + 1}
                    </span>
                    <div className="flex flex-col gap-0.5">
                      <span className="font-sans text-[14.5px] font-semibold text-zinc-800">{title}</span>
                      <span className="font-sans text-[13.5px] text-zinc-500 leading-snug">{text}</span>
                    </div>
                  </li>
                ))}
              </ol>
            </div>

            <div className="flex flex-col gap-1 bg-white/60 border border-zinc-200/50 rounded-[16px] p-4">
              <span className="font-sans text-[10px] font-bold tracking-[0.2em] text-zinc-400 uppercase">Tour pricing</span>
              <span className="font-sans text-[14px] font-semibold text-zinc-800 leading-snug">{contact.tourPricingNotice}</span>
            </div>

            <p className="font-sans text-[13.5px] text-zinc-500 leading-relaxed">
              Prefer to chat?{" "}
              <Link href={contact.waUrl} target="_blank" rel="noopener noreferrer" className="text-brand font-semibold hover:underline">
                Message us on WhatsApp
              </Link>
              .
            </p>
          </aside>
        </Reveal>
      </div>
    </Section>
  );
}
