'use client';

import * as React from 'react';
import { CalendarCheck, Clock, History, Inbox, Loader2, RotateCcw, Search, X } from 'lucide-react';
import SegmentedControl from './SegmentedControl';
import BookingCard from './BookingCard';
import BookingDetailModal from './BookingDetailModal';
import type { Booking, BookingSettings } from '@/lib/bookings/types';

// Admin Bookings tab (docs/booking-feature.md §7). Unlike the CMS tabs it loads its own data,
// because bookings are paged and filtered in D1 rather than loaded as one list.

type Filter = 'pending' | 'upcoming' | 'past' | 'all';

const EMPTY_TEXT: Record<Filter, string> = {
  pending: 'No requests waiting for you.',
  upcoming: 'No confirmed tours coming up.',
  past: 'No past bookings yet.',
  all: 'No bookings yet.',
};

type ListResponse = {
  ok?: boolean;
  items?: Booking[];
  nextCursor?: string | null;
  counts?: { pending: number };
  error?: string;
};

type ListState = { key: string; items: Booking[]; nextCursor: string | null; error: string | null };

interface BookingsTabProps {
  showFeedback: (type: 'success' | 'error', message: string) => void;
  onPendingCount: (count: number) => void;
  /** From /admin?booking=<id>: open this booking first */
  openBookingId: string | null;
  /** Suggested prices and templates for the action forms */
  bookingSettings: BookingSettings;
}

export default function BookingsTab({ showFeedback, onPendingCount, openBookingId, bookingSettings }: BookingsTabProps) {
  const [filter, setFilter] = React.useState<Filter>('pending');
  const [search, setSearch] = React.useState('');
  const [query, setQuery] = React.useState(''); // debounced search
  const [refresh, setRefresh] = React.useState(0);
  const [list, setList] = React.useState<ListState | null>(null);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const [selectedId, setSelectedId] = React.useState<string | null>(openBookingId);

  const key = `${filter}|${query}|${refresh}`;
  const loading = list?.key !== key;

  // Debounce typing in the search box
  React.useEffect(() => {
    const t = setTimeout(() => setQuery(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const fetchPage = React.useCallback(
    async (cursor: string | null): Promise<ListResponse> => {
      const params = new URLSearchParams({ filter });
      if (query) params.set('q', query);
      if (cursor) params.set('cursor', cursor);
      const res = await fetch(`/api/admin/bookings?${params}`, { cache: 'no-store' });
      const data = (await res.json().catch(() => ({}))) as ListResponse;
      if (!res.ok || !data.ok) throw new Error(data.error || 'Could not load bookings.');
      if (data.counts) onPendingCount(data.counts.pending);
      return data;
    },
    [filter, query, onPendingCount],
  );

  // First page whenever the filter, search or refresh counter changes
  React.useEffect(() => {
    let cancelled = false;
    fetchPage(null)
      .then((data) => {
        if (!cancelled) setList({ key, items: data.items ?? [], nextCursor: data.nextCursor ?? null, error: null });
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setList({ key, items: [], nextCursor: null, error: err instanceof Error ? err.message : 'Could not load bookings.' });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [key, fetchPage]);

  async function loadMore() {
    if (!list || list.nextCursor === null || loadingMore) return;
    setLoadingMore(true);
    try {
      const data = await fetchPage(list.nextCursor);
      setList((prev) =>
        prev && prev.key === key
          ? {
              ...prev,
              // Skip anything already shown (e.g. a booking edited between pages)
              items: [...prev.items, ...(data.items ?? []).filter((b) => !prev.items.some((p) => p.id === b.id))],
              nextCursor: data.nextCursor ?? null,
            }
          : prev,
      );
    } catch (err: unknown) {
      showFeedback('error', err instanceof Error ? err.message : 'Could not load more bookings.');
    } finally {
      setLoadingMore(false);
    }
  }

  function closeDetails() {
    setSelectedId(null);
    // Drop ?booking=<id> so a reload doesn't reopen it
    if (window.location.search.includes('booking=')) window.history.replaceState(null, '', '/admin');
  }

  const isFiltering = search.trim() !== '';

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Header + search */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 sm:gap-4">
        <div>
          <span className="font-sans text-[9px] sm:text-[10px] font-bold tracking-[0.35em] text-brand uppercase">
            Tour Requests
          </span>
          <h2 className="font-serif text-lg sm:text-2xl text-zinc-900 font-medium leading-snug mt-1">
            Bookings
          </h2>
        </div>

        <div className="relative w-full sm:w-72 md:w-80">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-400 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, email or ref..."
            className="w-full bg-white border border-zinc-200 rounded-full pl-10 pr-8 py-2 text-base sm:text-sm text-zinc-900 placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-brand focus:border-transparent transition-all shadow-xs"
          />
          {search && (
            <button
              onClick={() => setSearch('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 transition-colors cursor-pointer"
              aria-label="Clear search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="flex items-center justify-between gap-2 overflow-x-auto no-scrollbar py-1">
        <SegmentedControl<Filter>
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'pending', label: 'Pending', icon: Inbox },
            { value: 'upcoming', label: 'Upcoming', icon: CalendarCheck },
            { value: 'past', label: 'Past', icon: History },
            { value: 'all', label: 'All', icon: Clock },
          ]}
          activeColor="bg-zinc-900"
          hideIconsOnMobile
          className="shrink-0"
        />
        {/* Icon-only on phones so the filters and Refresh fit on one line */}
        <button
          onClick={() => setRefresh((n) => n + 1)}
          disabled={loading}
          className="inline-flex items-center justify-center gap-1 text-xs font-semibold text-zinc-600 hover:text-zinc-900 bg-white sm:bg-zinc-100 hover:bg-zinc-200 border border-zinc-200/80 sm:border-transparent shadow-xs sm:shadow-none size-9 sm:size-auto sm:px-3 sm:py-1.5 rounded-full transition-colors shrink-0 cursor-pointer disabled:opacity-50"
          title="Reload the list"
          aria-label="Refresh"
        >
          <RotateCcw className={`w-4 h-4 sm:w-3.5 sm:h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span className="hidden sm:inline">Refresh</span>
        </button>
      </div>

      {/* List */}
      {loading && !list ? (
        <div className="flex justify-center py-16">
          <Loader2 className="w-6 h-6 text-zinc-400 animate-spin" />
        </div>
      ) : list?.error && !loading ? (
        <div className="text-center py-12 bg-white border border-red-200 rounded-2xl p-6">
          <p className="text-sm font-medium text-red-700">{list.error}</p>
          <button
            onClick={() => setRefresh((n) => n + 1)}
            className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-brand hover:text-brand-hover bg-brand/10 hover:bg-brand/20 px-4 py-2 rounded-full transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Try again
          </button>
        </div>
      ) : list && list.items.length === 0 ? (
        <div className="text-center py-12 sm:py-16 border-2 border-dashed border-zinc-200 rounded-2xl p-4 bg-white/50">
          <p className="text-xs sm:text-sm text-zinc-400">
            {isFiltering ? 'No bookings match your search.' : EMPTY_TEXT[filter]}
          </p>
        </div>
      ) : (
        <div className={`space-y-4 transition-opacity ${loading ? 'opacity-50' : ''}`}>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 sm:gap-4">
            {list?.items.map((b) => <BookingCard key={b.id} booking={b} onOpen={setSelectedId} />)}
          </div>
          {list?.nextCursor !== null && (
            <div className="flex justify-center">
              <button
                onClick={loadMore}
                disabled={loadingMore}
                className="inline-flex items-center gap-2 text-xs sm:text-sm font-semibold text-zinc-700 bg-white border border-zinc-200 hover:bg-zinc-50 px-5 py-2.5 rounded-full transition-colors cursor-pointer disabled:opacity-50"
              >
                {loadingMore && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Load more
              </button>
            </div>
          )}
        </div>
      )}

      <BookingDetailModal
        bookingId={selectedId}
        bookingSettings={bookingSettings}
        onClose={closeDetails}
        onChanged={() => setRefresh((n) => n + 1)}
        showFeedback={showFeedback}
      />
    </div>
  );
}
