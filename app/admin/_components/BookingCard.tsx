'use client';

import * as React from 'react';
import { CalendarDays, Clock, Repeat, Users } from 'lucide-react';
import type { Booking, BookingStatus } from '@/lib/bookings/types';
import { STATUS_LABELS, formatTourDate, guestsLabel, whenLabel } from '@/lib/bookings/format';
import { countryName } from '@/lib/countries';

const STATUS_STYLES: Record<BookingStatus, string> = {
  pending: 'bg-amber-50 text-amber-800 border-amber-200',
  confirmed: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  declined: 'bg-zinc-100 text-zinc-600 border-zinc-200',
  cancelled: 'bg-red-50 text-red-700 border-red-200',
  completed: 'bg-sky-50 text-sky-800 border-sky-200',
  no_show: 'bg-zinc-900 text-white border-zinc-900',
};

export function StatusBadge({ status }: { status: BookingStatus }) {
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] sm:text-[11px] font-bold border ${STATUS_STYLES[status]}`}
    >
      {STATUS_LABELS[status]}
    </span>
  );
}

export function RescheduledBadge() {
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] sm:text-[11px] font-bold border bg-violet-50 text-violet-800 border-violet-200">
      <Repeat className="w-3 h-3" />
      Rescheduled
    </span>
  );
}

interface BookingCardProps {
  booking: Booking;
  onOpen: (id: string) => void;
}

export default function BookingCard({ booking: b, onOpen }: BookingCardProps) {
  return (
    <button
      type="button"
      onClick={() => onOpen(b.id)}
      className="w-full text-left bg-white rounded-xl sm:rounded-2xl border border-zinc-200 p-4 sm:p-5 shadow-xs hover:shadow-md hover:border-zinc-300 transition-all cursor-pointer flex flex-col gap-3"
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="font-mono text-xs sm:text-sm font-bold text-zinc-900 tracking-wider">{b.ref}</span>
        <div className="flex items-center gap-1.5">
          {b.rescheduled && b.status === 'confirmed' && <RescheduledBadge />}
          <StatusBadge status={b.status} />
        </div>
      </div>

      <div className="min-w-0">
        <div className="font-semibold text-sm sm:text-base text-zinc-900 truncate">{b.name}</div>
        <div className="text-xs text-zinc-500 truncate">{countryName(b.country)}</div>
      </div>

      <div className="flex items-center gap-x-4 gap-y-1.5 flex-wrap text-xs text-zinc-600">
        <span className="inline-flex items-center gap-1.5">
          <CalendarDays className="w-3.5 h-3.5 text-brand" />
          {formatTourDate(b.tourDate)}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Clock className="w-3.5 h-3.5 text-brand" />
          {whenLabel(b)}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Users className="w-3.5 h-3.5 text-brand" />
          {guestsLabel(b.adults, b.children)}
        </span>
      </div>
    </button>
  );
}
