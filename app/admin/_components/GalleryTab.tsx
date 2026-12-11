"use client";

import * as React from "react";
import { flushSync } from "react-dom";
import {
  Search,
  X,
  Image as ImageIcon,
  Video,
  Eye,
  EyeOff,
  RotateCcw,
} from "lucide-react";
import SegmentedControl from "./SegmentedControl";
import GalleryUploadCard from "./GalleryUploadCard";
import GalleryItemCard from "./GalleryItemCard";
import EditGalleryModal from "./EditGalleryModal";
import ConfirmDeleteModal from "./ConfirmDeleteModal";
import type { GalleryItem } from "@/lib/types";

interface GalleryTabProps {
  galleryList: GalleryItem[];
  setGalleryList: React.Dispatch<React.SetStateAction<GalleryItem[]>>;
  featuredGalleryList: GalleryItem[];
  setFeaturedGalleryList: React.Dispatch<React.SetStateAction<GalleryItem[]>>;
  showFeedback: (type: "success" | "error", message: string) => void;
  deletingId: string | null;
  setDeletingId: React.Dispatch<React.SetStateAction<string | null>>;
}

type GallerySection = "main" | "featured";
type VisibilityFilter = "all" | "visible" | "hidden";
type TypeFilter = "all" | "image" | "video";
type SpanFilter = "all" | "tall";

/** Moves one item a step towards the start or end; returns the same array if it can't move. */
function moveItem(
  list: GalleryItem[],
  itemId: string,
  direction: "prev" | "next",
): GalleryItem[] {
  const from = list.findIndex((i) => i.id === itemId);
  const to = direction === "prev" ? from - 1 : from + 1;
  if (from === -1 || to < 0 || to >= list.length) return list;
  const next = [...list];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

export default function GalleryTab({
  galleryList,
  setGalleryList,
  featuredGalleryList,
  setFeaturedGalleryList,
  showFeedback,
  deletingId,
  setDeletingId,
}: GalleryTabProps) {
  const [section, setSection] = React.useState<GallerySection>("main");
  const [editingItem, setEditingItem] = React.useState<GalleryItem | null>(
    null,
  );
  const [deletingItem, setDeletingItem] = React.useState<GalleryItem | null>(
    null,
  );

  // Active section configuration
  const isFeatured = section === "featured";
  const activeList = isFeatured ? featuredGalleryList : galleryList;
  const setActiveList = isFeatured ? setFeaturedGalleryList : setGalleryList;
  const apiEndpoint = isFeatured
    ? "/api/admin/featured-gallery"
    : "/api/admin/gallery";

  // Search & Filter state
  const [searchQuery, setSearchQuery] = React.useState("");
  const [visibilityFilter, setVisibilityFilter] =
    React.useState<VisibilityFilter>("all");
  const [typeFilter, setTypeFilter] = React.useState<TypeFilter>("all");
  const [spanFilter, setSpanFilter] = React.useState<SpanFilter>("all");

  async function handleConfirmDelete() {
    if (!deletingItem) return;
    const id = deletingItem.id;
    setDeletingId(id);
    try {
      const res = await fetch(apiEndpoint, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      if (!res.ok) throw new Error("Delete failed");
      setActiveList((prev) => prev.filter((i) => i.id !== id));
      showFeedback(
        "success",
        isFeatured
          ? "Item removed from featured."
          : "Item removed from gallery.",
      );
      setDeletingItem(null);
    } catch (err: unknown) {
      showFeedback(
        "error",
        err instanceof Error ? err.message : "Delete failed",
      );
    } finally {
      setDeletingId(null);
    }
  }

  function handleUpdate(updated: GalleryItem) {
    setActiveList((prev) =>
      prev.map((item) => (item.id === updated.id ? updated : item)),
    );
  }

  async function handleToggleVisibility(item: GalleryItem) {
    const newHidden = !item.hidden;
    // Optimistic update
    setActiveList((prev) =>
      prev.map((i) => (i.id === item.id ? { ...i, hidden: newHidden } : i)),
    );
    try {
      const res = await fetch(apiEndpoint, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id, hidden: newHidden }),
      });
      if (!res.ok) throw new Error("Visibility update failed");
      showFeedback(
        "success",
        newHidden
          ? "Media is now hidden from website."
          : "Media is now visible on website.",
      );
    } catch (err: unknown) {
      // Revert on error
      setActiveList((prev) =>
        prev.map((i) => (i.id === item.id ? { ...i, hidden: item.hidden } : i)),
      );
      showFeedback(
        "error",
        err instanceof Error ? err.message : "Failed to update visibility",
      );
    }
  }

  // Latest committed list, so a save sends the current order (including items uploaded
  // since the click) rather than the order captured when the button was pressed.
  const listRef = React.useRef(activeList);
  React.useLayoutEffect(() => {
    listRef.current = activeList;
  }, [activeList]);

  // Reorder saves run one at a time, in click order
  const moveQueue = React.useRef<Promise<void>>(Promise.resolve());

  function handleMove(itemId: string, direction: "prev" | "next") {
    if (moveItem(listRef.current, itemId, direction) === listRef.current) return;

    // Optimistic update, committed now so listRef holds the new order
    flushSync(() => setActiveList((prev) => moveItem(prev, itemId, direction)));
    const orderedIds = listRef.current.map((i) => i.id);
    const endpoint = apiEndpoint;
    const setList = setActiveList;

    moveQueue.current = moveQueue.current.then(async () => {
      try {
        const res = await fetch(endpoint, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ orderedIds }),
        });
        if (!res.ok) throw new Error("Reorder failed");
        showFeedback("success", "Sequence updated.");
      } catch (err: unknown) {
        // Undo only this move; later moves (and uploads) stay
        setList((prev) =>
          moveItem(prev, itemId, direction === "prev" ? "next" : "prev"),
        );
        showFeedback(
          "error",
          err instanceof Error ? err.message : "Failed to save sequence",
        );
      }
    });
  }

  // Filtered gallery items computation
  const filteredGallery = React.useMemo(() => {
    return activeList.filter((item) => {
      // 1. Search Query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const altMatch = (item.alt || "").toLowerCase().includes(q);
        const typeMatch = item.type.toLowerCase().includes(q);
        if (!altMatch && !typeMatch) return false;
      }

      // 2. Visibility
      if (visibilityFilter === "visible" && item.hidden === true) return false;
      if (visibilityFilter === "hidden" && item.hidden !== true) return false;

      // 3. Media Type
      if (typeFilter !== "all" && item.type !== typeFilter) return false;

      // 4. Span
      if (spanFilter !== "all" && (item.span || "normal") !== spanFilter)
        return false;

      return true;
    });
  }, [activeList, searchQuery, visibilityFilter, typeFilter, spanFilter]);

  const isFiltering =
    searchQuery.trim() !== "" ||
    visibilityFilter !== "all" ||
    typeFilter !== "all" ||
    spanFilter !== "all";

  function resetFilters() {
    setSearchQuery("");
    setVisibilityFilter("all");
    setTypeFilter("all");
    setSpanFilter("all");
  }

  return (
    <div className="space-y-6 sm:space-y-8">
      {/* Top Section Navigator (Gallery vs Featured) */}
      <div className="bg-white rounded-2xl sm:rounded-3xl border border-zinc-200/80 p-3 sm:p-4 shadow-xs">
        <div className="flex items-center gap-2">
          <SegmentedControl<GallerySection>
            value={section}
            onChange={(val) => {
              setSection(val);
              resetFilters();
            }}
            options={[
              { value: "main", label: "Gallery" },
              { value: "featured", label: "Featured" },
            ]}
            activeColor="bg-brand"
            className="bg-zinc-100/90 border-zinc-200/60"
          />
        </div>
      </div>

      {/* Upload Card for the active section */}
      <GalleryUploadCard
        key={section}
        apiEndpoint={apiEndpoint}
        tag={isFeatured ? "Featured Upload" : "Gallery Upload"}
        title={
          isFeatured ? (
            <>
              Add to <span className="italic text-brand">Featured</span>
            </>
          ) : (
            <>
              Add to <span className="italic">Gallery</span>
            </>
          )
        }
        onUpload={(item) => setActiveList((prev) => [item, ...prev])}
        showFeedback={showFeedback}
      />

      {/* Published items Header & Filters */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
          <div className="shrink-0 flex items-center gap-2">
            <h3 className="font-serif text-base sm:text-lg text-zinc-900 font-medium whitespace-nowrap">
              {isFeatured ? "Featured" : "Published"}{" "}
              <span className="italic">Media</span>
            </h3>
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-zinc-100 text-zinc-700 border border-zinc-200">
              {activeList.length} item{activeList.length === 1 ? "" : "s"}
            </span>
          </div>

          {/* Search Box */}
          <div className="relative w-full sm:w-72 md:w-80">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-400 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search captions or type..."
              className="w-full bg-white border border-zinc-200 rounded-full pl-10 pr-8 py-2 text-xs sm:text-sm text-zinc-900 placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-brand focus:border-transparent transition-all shadow-xs"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 transition-colors cursor-pointer"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Filter Chips Bar */}
        {activeList.length > 0 && (
          <div className="flex items-center justify-between gap-2 overflow-x-auto no-scrollbar py-1">
            <div className="flex items-center gap-2 sm:gap-2.5 flex-wrap">
              {/* Visibility filters */}
              <SegmentedControl<VisibilityFilter>
                value={visibilityFilter}
                onChange={setVisibilityFilter}
                options={[
                  { value: "all", label: "All" },
                  { value: "visible", label: "Visible", icon: Eye },
                  { value: "hidden", label: "Hidden", icon: EyeOff },
                ]}
                activeColor="bg-zinc-900"
              />

              {/* Media Type filters */}
              <SegmentedControl<TypeFilter>
                value={typeFilter}
                onChange={setTypeFilter}
                options={[
                  { value: "all", label: "All Types" },
                  { value: "image", label: "Photos", icon: ImageIcon },
                  { value: "video", label: "Videos", icon: Video },
                ]}
                activeColor="bg-brand"
              />

              {/* Span layout filter */}
              <SegmentedControl<SpanFilter>
                value={spanFilter}
                onChange={setSpanFilter}
                options={[
                  { value: "all", label: "All Layouts" },
                  { value: "tall", label: "Tall (2×1) only" },
                ]}
                activeColor="bg-zinc-800"
              />
            </div>

            {/* Clear all filters button */}
            {isFiltering && (
              <button
                onClick={resetFilters}
                className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-500 hover:text-zinc-900 bg-zinc-100 hover:bg-zinc-200 px-3 py-1.5 rounded-full transition-colors shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            )}
          </div>
        )}

        {/* Gallery Grid or Empty states */}
        {activeList.length === 0 ? (
          <div className="text-center py-12 sm:py-16 border-2 border-dashed border-zinc-200 rounded-2xl p-4 bg-white/50">
            <p className="text-xs sm:text-sm text-zinc-400">
              {isFeatured
                ? "No featured photos uploaded yet."
                : "No gallery media uploaded yet."}
            </p>
            <p className="text-[11px] sm:text-xs text-zinc-300 mt-1">
              {isFeatured
                ? "The home page uses fallback featured photos until you upload custom ones here."
                : "Static gallery images are displayed on /gallery until you add some here."}
            </p>
          </div>
        ) : filteredGallery.length === 0 ? (
          <div className="text-center py-12 sm:py-16 bg-white border border-zinc-200 rounded-2xl p-6 shadow-xs animate-in fade-in duration-200">
            <Search className="w-8 h-8 text-zinc-300 mx-auto mb-2" />
            <p className="text-sm font-medium text-zinc-800">
              No media matches your search &amp; filters
            </p>
            <p className="text-xs text-zinc-400 mt-1 mb-4">
              Try searching for a different keyword or resetting filters.
            </p>
            <button
              onClick={resetFilters}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand hover:text-brand-hover bg-brand/10 hover:bg-brand/20 px-4 py-2 rounded-full transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset all filters</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2.5 sm:gap-4">
            {filteredGallery.map((item, index) => {
              const originalIndex = activeList.findIndex(
                (i) => i.id === item.id,
              );
              return (
                <GalleryItemCard
                  key={item.id}
                  item={item}
                  index={originalIndex >= 0 ? originalIndex : index}
                  canMovePrev={originalIndex > 0}
                  canMoveNext={originalIndex < activeList.length - 1}
                  onMove={(dir) => handleMove(item.id, dir)}
                  onEdit={(i) => setEditingItem(i)}
                  onToggleVisibility={handleToggleVisibility}
                  onDelete={(i) => setDeletingItem(i)}
                  deleting={deletingId === item.id}
                />
              );
            })}
          </div>
        )}
      </div>

      {/* Edit Modal */}
      <EditGalleryModal
        item={editingItem}
        apiEndpoint={apiEndpoint}
        isOpen={Boolean(editingItem)}
        onClose={() => setEditingItem(null)}
        onUpdate={handleUpdate}
        showFeedback={showFeedback}
      />

      {/* Custom Confirm Delete Modal */}
      <ConfirmDeleteModal
        isOpen={Boolean(deletingItem)}
        title={isFeatured ? "Delete Featured Photo" : "Delete Gallery Media"}
        description={
          isFeatured
            ? "Are you sure you want to remove this photo from the home page featured preview?"
            : "Are you sure you want to remove this media item from the live gallery page?"
        }
        itemPreview={deletingItem?.alt}
        isDeleting={Boolean(deletingId)}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeletingItem(null)}
      />
    </div>
  );
}
