"use client";

import { Calendar } from "@/components/ui/calendar";
import { cn } from "@/lib/utils";

// Inline month calendar for picking one date (docs/booking-feature.md E-D4).
// Values are "YYYY-MM-DD" strings (Sri Lanka calendar dates, as used everywhere in bookings).
// They're turned into local-noon Dates only for display, so no time zone can shift the day.

function toDate(value: string): Date | undefined {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12) : undefined;
}

function toValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** "Friday, 12 December 2026" */
function longDate(date: Date): string {
  return date.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

interface DateCalendarProps {
  /** Focus target for error handling; the group is focusable (tabIndex -1). */
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** First and last selectable dates, "YYYY-MM-DD" */
  min: string;
  max: string;
  invalid?: boolean;
  describedBy?: string;
  className?: string;
}

export default function DateCalendar({
  id,
  label,
  value,
  onChange,
  min,
  max,
  invalid,
  describedBy,
  className,
}: DateCalendarProps) {
  const selected = toDate(value);
  const minDate = toDate(min);
  const maxDate = toDate(max);

  return (
    <div
      id={id}
      role="group"
      aria-label={label}
      aria-describedby={describedBy}
      tabIndex={-1}
      className={cn(
        "w-full rounded-2xl border border-zinc-200 bg-white p-2 sm:p-3 outline-none transition-colors",
        "focus:border-brand focus:ring-3 focus:ring-brand/20",
        invalid && "border-red-400 ring-3 ring-red-400/15",
        className,
      )}
    >
      <Calendar
        mode="single"
        required
        selected={selected}
        onSelect={(date) => {
          if (date) onChange(toValue(date));
        }}
        defaultMonth={selected ?? minDate}
        startMonth={minDate}
        endMonth={maxDate}
        disabled={[...(minDate ? [{ before: minDate }] : []), ...(maxDate ? [{ after: maxDate }] : [])]}
        showOutsideDays={false}
        // Brand colour for the selected day. Cells grow to fill the full width (≥ 32 px): square
        // on phones; from `sm` up they'd get too tall, so they keep a fixed 48 px height instead.
        // (`rdp-day` is on both the cell and its button.)
        className={cn(
          "w-full bg-transparent p-0 [--cell-size:--spacing(8)] [--primary:var(--color-brand)] [--primary-foreground:#fff]",
          "sm:[&_.rdp-day]:aspect-auto sm:[&_button.rdp-day]:h-12",
        )}
        classNames={{ root: "w-full" }}
      />
      <p className="mt-2 px-1 pb-1 font-sans text-[13.5px] text-zinc-600" aria-live="polite">
        {selected ? (
          <>
            <span className="text-zinc-400">Selected: </span>
            <span className="font-semibold text-zinc-900">{longDate(selected)}</span>
          </>
        ) : (
          <span className="text-zinc-400">Tap a date to choose it.</span>
        )}
      </p>
    </div>
  );
}
