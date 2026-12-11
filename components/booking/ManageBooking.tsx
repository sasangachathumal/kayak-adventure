"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { AlertTriangle, CalendarX2, CheckCircle2, Clock, Info, Navigation, XCircle } from "lucide-react";
import Section from "../shared/Section";
import Reveal from "../shared/Reveal";
import { cn } from "@/lib/utils";
import { getContactLinks } from "@/lib/content";
import type { SiteSettings } from "@/lib/types";
import { TIME_WINDOW_LABELS, type BookingStatus, type ManageView } from "@/lib/bookings/types";
import { STATUS_LABELS, formatDuration, formatPrice, formatTourDate, guestsLabel } from "@/lib/bookings/format";

// The customer's manage page body (/booking/<token>, docs/booking-feature.md §7): status and
// details, plus Cancel while allowed (pending, or confirmed until 24 h before the start).

const STATUS_STYLES: Record<BookingStatus, string> = {
  pending: "bg-amber-50 text-amber-800 border-amber-200",
  confirmed: "bg-emerald-50 text-emerald-800 border-emerald-200",
  declined: "bg-zinc-100 text-zinc-700 border-zinc-200",
  cancelled: "bg-zinc-100 text-zinc-700 border-zinc-200",
  completed: "bg-brand-light/50 text-zinc-800 border-brand/20",
  no_show: "bg-zinc-100 text-zinc-700 border-zinc-200",
};

const STATUS_TEXT: Record<BookingStatus, string> = {
  pending: "We've received your request. We'll check the weather and tides, then confirm your start time and price on WhatsApp or by email.",
  confirmed: "Your tour is confirmed. See you at the lagoon!",
  declined: "Sorry, we couldn't take this booking. Message us on WhatsApp and we'll help you find another date.",
  cancelled: "This booking is cancelled.",
  completed: "Tour completed. Thank you for paddling with us!",
  no_show: "This tour was marked as missed. Message us on WhatsApp if you'd like to book again.",
};

const labelClass = "font-sans text-[11px] font-bold tracking-[0.2em] text-zinc-400 uppercase shrink-0";
const valueClass = "font-sans text-[14px] font-semibold text-zinc-800 text-right";

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between items-baseline gap-4">
      <span className={labelClass}>{label}</span>
      <span className={valueClass}>{children}</span>
    </div>
  );
}

interface ManageBookingProps {
  token: string;
  initial: ManageView | null;
  /** The booking couldn't be read (D1 error), as opposed to an unknown link. */
  loadFailed?: boolean;
  settings?: SiteSettings;
  /** Google Maps directions to the meeting point, shown while the booking is active. */
  directionsUrl?: string;
}

export default function ManageBooking({ token, initial, loadFailed, settings, directionsUrl }: ManageBookingProps) {
  const contact = getContactLinks(settings);
  const [view, setView] = useState<ManageView | null>(initial);
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [cancelled, setCancelled] = useState(false);

  const waLink = (text: string) => `https://wa.me/${contact.waDigits}?text=${encodeURIComponent(text)}`;

  const cancelBooking = async () => {
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch("/api/bookings/manage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, action: "cancel" }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; booking?: ManageView; error?: string };
      if (data.booking) setView(data.booking);
      if (res.ok && data.ok) {
        setCancelled(true);
        setConfirming(false);
        return;
      }
      setConfirming(false);
      setError(data.error || "Something went wrong. Please try again, or message us on WhatsApp.");
    } catch {
      setError("We couldn't reach the server. Check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  };

  // ── Couldn't load / unknown link ─────────────────────────────────────────────
  if (!view) {
    return (
      <Section className="bg-[#f0efeb] py-10 sm:py-16" containerClassName="flex justify-center px-5 min-[400px]:px-8">
        <Reveal variant="fade-up" duration={700} className="w-full max-w-xl">
          <div className="bg-white rounded-[28px] border border-zinc-200/60 shadow-sm p-6 sm:p-10 flex flex-col items-center text-center gap-5">
            <CalendarX2 className="size-12 text-zinc-400" />
            <h1 className="font-serif text-[28px] sm:text-[34px] text-zinc-900 font-medium leading-tight">
              {loadFailed ? "Something went wrong." : "Booking not found."}
            </h1>
            <p className="font-sans text-[15px] text-zinc-600 leading-[1.7] max-w-md">
              {loadFailed
                ? "We couldn't load your booking just now. Please refresh the page in a moment."
                : "This link doesn't match a booking. Check that you copied the whole link, or message us with your booking reference."}
            </p>
            <Link
              href={waLink("Hi! I have a question about my booking.")}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center h-12 px-6 rounded-full bg-zinc-950 text-white font-sans text-[14px] font-medium hover:bg-brand transition-colors"
            >
              Message us on WhatsApp
            </Link>
          </div>
        </Reveal>
      </Section>
    );
  }

  // ── Booking ──────────────────────────────────────────────────────────────────
  const active = view.status === "pending" || view.status === "confirmed";
  const lateForOnlineCancel = !view.cancelOff && view.status === "confirmed" && !view.canCancel;
  // The owner has turned off online cancelling: say how to cancel instead
  const cancelOffNote = view.cancelOff && active && !cancelled;

  return (
    <Section className="bg-[#f0efeb] py-10 sm:py-16" containerClassName="flex justify-center px-5 min-[400px]:px-8">
      <Reveal variant="fade-up" duration={700} className="w-full max-w-xl">
        <div className="bg-white rounded-[28px] border border-zinc-200/60 shadow-sm p-5 min-[400px]:p-6 sm:p-10 flex flex-col gap-6">
          {/* Header */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-col gap-1">
              <span className={labelClass}>Your booking</span>
              <h1 className="font-sans text-[22px] font-bold text-zinc-900 tracking-wider">{view.ref}</h1>
            </div>
            <span
              className={cn(
                "inline-flex items-center h-8 px-3.5 rounded-full border font-sans text-[13px] font-semibold",
                STATUS_STYLES[view.status],
              )}
            >
              {STATUS_LABELS[view.status]}
            </span>
          </div>

          {cancelled ? (
            <p className="flex gap-3 font-sans text-[14px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3" role="status">
              <CheckCircle2 className="size-5 shrink-0 mt-px" />
              Your booking is cancelled. If you&apos;d like another date, you&apos;re welcome to book again.
            </p>
          ) : (
            <p className="font-sans text-[15px] text-zinc-600 leading-[1.7]">{STATUS_TEXT[view.status]}</p>
          )}

          {view.rescheduled && view.status === "confirmed" && (
            <p className="flex gap-3 font-sans text-[13.5px] text-zinc-700 bg-brand-light/40 border border-brand/20 rounded-xl px-4 py-3">
              <Info className="size-5 shrink-0 text-brand mt-px" />
              Your tour has been moved. The details below are the latest.
            </p>
          )}

          {/* Details */}
          <div className="rounded-2xl bg-[#f7f6f3] border border-zinc-200/60 p-5 flex flex-col gap-3">
            <Row label="Date">{formatTourDate(view.tourDate)}</Row>
            {view.confirmedTime ? (
              <Row label="Start time">
                {view.confirmedTime} <span className="font-medium text-zinc-500">(Sri Lanka time)</span>
              </Row>
            ) : (
              <Row label="Preferred time">{TIME_WINDOW_LABELS[view.timeWindow]}</Row>
            )}
            {view.durationMinutes !== null && <Row label="Length">{formatDuration(view.durationMinutes)}</Row>}
            <Row label="Guests">{guestsLabel(view.adults, view.children)}</Row>
            {view.priceAmountCents !== null && view.priceCurrency && (
              <Row label="Price">
                {formatPrice(view.priceAmountCents, view.priceCurrency)}{" "}
                <span className="font-medium text-zinc-500">(pay on arrival)</span>
              </Row>
            )}
          </div>

          {active && directionsUrl && (
            <Link
              href={directionsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="self-start inline-flex items-center gap-2 h-11 px-5 rounded-full border border-zinc-200 bg-white text-zinc-800 font-sans text-[14px] font-medium hover:border-brand hover:text-brand transition-colors"
            >
              <Navigation className="size-4" />
              Get directions
            </Link>
          )}

          {view.ownerMessage && (
            <div className="flex flex-col gap-2">
              <span className={labelClass}>Message from us</span>
              <p className="font-sans text-[14.5px] text-zinc-700 leading-relaxed whitespace-pre-line">{view.ownerMessage}</p>
            </div>
          )}

          {error && (
            <p className="flex gap-3 font-sans text-[13.5px] text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-3" role="alert">
              <AlertTriangle className="size-5 shrink-0 mt-px" />
              {error}
            </p>
          )}

          {/* Cancel */}
          {view.canCancel && !cancelled && (
            <div className="flex flex-col gap-3 border-t border-zinc-100 pt-6">
              {confirming ? (
                <>
                  <p className="font-sans text-[14.5px] font-semibold text-zinc-800">
                    Cancel this booking? This can&apos;t be undone.
                  </p>
                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={cancelBooking}
                      disabled={submitting}
                      className="inline-flex items-center gap-2 h-11 px-5 rounded-full bg-red-600 text-white font-sans text-[14px] font-medium hover:bg-red-700 disabled:opacity-60 cursor-pointer transition-colors"
                    >
                      <XCircle className="size-4" />
                      {submitting ? "Cancelling…" : "Yes, cancel it"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirming(false)}
                      disabled={submitting}
                      className="inline-flex items-center h-11 px-5 rounded-full border border-zinc-200 bg-white text-zinc-700 font-sans text-[14px] font-medium hover:border-zinc-300 disabled:opacity-60 cursor-pointer transition-colors"
                    >
                      Keep my booking
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setError("");
                      setConfirming(true);
                    }}
                    className="self-start inline-flex items-center gap-2 h-11 px-5 rounded-full border border-red-200 bg-white text-red-700 font-sans text-[14px] font-medium hover:bg-red-50 cursor-pointer transition-colors"
                  >
                    <XCircle className="size-4" />
                    Cancel booking
                  </button>
                  {view.status === "confirmed" && (
                    <p className="flex gap-2 font-sans text-[12.5px] text-zinc-500 leading-snug">
                      <Clock className="size-4 shrink-0" />
                      You can cancel online until 24 hours before the start.
                    </p>
                  )}
                </>
              )}
            </div>
          )}

          {cancelOffNote && (
            <p className="flex gap-3 font-sans text-[13.5px] text-zinc-700 bg-[#f7f6f3] border border-zinc-200/60 rounded-xl px-4 py-3">
              <Info className="size-5 shrink-0 text-zinc-500 mt-px" />
              Need to cancel? Please message us on WhatsApp and we&apos;ll take care of it.
            </p>
          )}

          {lateForOnlineCancel && (
            <p className="flex gap-3 font-sans text-[13.5px] text-zinc-700 bg-[#f7f6f3] border border-zinc-200/60 rounded-xl px-4 py-3">
              <Clock className="size-5 shrink-0 text-zinc-500 mt-px" />
              Your tour starts in less than 24 hours, so it can no longer be cancelled online. Need to cancel or change
              something? Please message us on WhatsApp.
            </p>
          )}

          {/* Contact */}
          <div className="flex flex-col items-start gap-3 border-t border-zinc-100 pt-6">
            <p className="font-sans text-[13.5px] text-zinc-500 leading-relaxed">
              {active ? "Want a different date or time, or have a question?" : "Questions about this booking?"}
            </p>
            <Link
              href={waLink(`Hi! About my booking ${view.ref}:`)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center h-11 px-5 rounded-full bg-zinc-950 text-white font-sans text-[14px] font-medium hover:bg-brand transition-colors"
            >
              Message us on WhatsApp
            </Link>
            {!active && (
              <Link href="/book" className="font-sans text-[13px] text-zinc-500 underline underline-offset-4 hover:text-brand">
                Book another tour
              </Link>
            )}
          </div>
        </div>
      </Reveal>
    </Section>
  );
}
