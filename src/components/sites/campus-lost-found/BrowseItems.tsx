"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, ArrowRight, BellPlus, CalendarDays, Grid3x3, List, MapPin, MapPinned, RotateCcw, Search, SlidersHorizontal } from "lucide-react";
import { getCategoryMeta } from "@/lib/campus/categories";
import { campusLocations, itemCategories, type PublicItem } from "@/lib/campus/types";
import { useToast } from "@/components/ui/ToastProvider";
import { CategoryBadge, DialogModal, EmptyState, HighlightMatch, PageHeader, SkeletonCard, StatusChip } from "@/components/ui/CampusUI";
import ItemCard from "@/components/sites/campus-lost-found/ItemCard";
import { BrowseWarpBackground } from "@/components/sites/campus-lost-found/BrowseWarpBackground";
import { useCampusCatalog } from "@/components/sites/campus-lost-found/useCampusCatalog";
import styles from "@/components/sites/campus-lost-found/Campus.module.css";

const CampusMapExplorer = dynamic(
  () => import("@/components/sites/campus-lost-found/CampusMapClient").then((m) => m.CampusMapExplorer),
  { ssr: false, loading: () => <div className="campus-skeleton" style={{ height: 420 }} /> },
);

interface BoardResponse { items: PublicItem[]; page: number; pages: number; total: number; error?: string }

function presetFromDate(preset: "today" | "week" | "month"): string {
  const now = new Date();
  const offset = preset === "today" ? 1 : preset === "week" ? 7 : 30;
  return new Date(now.getTime() - offset * 86_400_000).toISOString().slice(0, 10);
}

export default function BrowseItems() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { pushToast } = useToast();
  const { catalog, catalogError, retryCatalog } = useCampusCatalog();
  const searchTimer = useRef<number | undefined>(undefined);

  const [items, setItems] = useState<PublicItem[]>([]);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [viewMode, setViewMode] = useState<"grid" | "list" | "map">("grid");
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [previewItem, setPreviewItem] = useState<PublicItem | null>(null);
  const [searchEdit, setSearchEdit] = useState<{ original: string; value: string } | null>(null);
  const [savingAlert, setSavingAlert] = useState(false);

  const filters = useMemo(() => ({
    q: searchParams.get("q") ?? "",
    kind: searchParams.get("kind") ?? "",
    category: searchParams.get("category") ?? "",
    location: searchParams.get("location") ?? searchParams.get("building") ?? "",
    status: searchParams.get("status") ?? "",
    from: searchParams.get("from") ?? "",
    sort: searchParams.get("sort") ?? "newest",
  }), [searchParams]);
  const queryString = searchParams.toString();
  const searchInput = searchEdit?.original === filters.q ? searchEdit.value : filters.q;
  const mapItemQuery = useMemo(() => {
    const params = new URLSearchParams(queryString);
    // Leave all building pins selectable while applying the board's other filters.
    params.delete("location");
    params.delete("building");
    return params.toString();
  }, [queryString]);

  useEffect(() => () => window.clearTimeout(searchTimer.current), []);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams(queryString);
    params.set("page", String(page));
    params.set("limit", "12");
    void Promise.resolve().then(() => {
      if (!controller.signal.aborted) {
        setError("");
        setLoading(true);
      }
    });
    fetch(`/api/items?${params.toString()}`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const result = (await response.json()) as BoardResponse;
        if (!response.ok) throw new Error(result.error ?? "The campus board could not be loaded.");
        return result;
      })
      .then((result) => {
        if (controller.signal.aborted) return;
        const apply = () => {
          if (controller.signal.aborted) return;
          setItems(result.items);
          setPages(result.pages);
          setTotal(result.total);
        };
        const docVt = document as Document & { startViewTransition?: (cb: () => void) => void };
        const reduce = document.documentElement.dataset.reduceMotion === "true" || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        if (!reduce && typeof docVt.startViewTransition === "function" && result.items.length <= 12) {
          docVt.startViewTransition(apply);
        } else {
          apply();
        }
      })
      .catch((fetchError: unknown) => {
        if (!controller.signal.aborted) {
          setError(fetchError instanceof Error ? fetchError.message : "The campus board could not be loaded.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [attempt, page, queryString]);

  function pushParams(next: Partial<typeof filters>) {
    const params = new URLSearchParams(window.location.search);
    for (const [key, input] of Object.entries(next)) {
      const value = input.trim();
      if (key === "location") params.delete("building");
      if (value && !(key === "sort" && value === "newest")) params.set(key, value);
      else params.delete(key);
    }
    setPage(1);
    const nextSearch = params.size ? `?${params.toString()}` : "";
    if (nextSearch !== window.location.search) window.history.replaceState(null, "", `/browse${nextSearch}`);
  }

  function editSearch(value: string) {
    window.clearTimeout(searchTimer.current);
    setSearchEdit({ original: filters.q, value });
    searchTimer.current = window.setTimeout(() => {
      pushParams({ q: value });
      setSearchEdit(null);
    }, 260);
  }

  function resetFilters() {
    window.clearTimeout(searchTimer.current);
    setSearchEdit(null);
    setPage(1);
    if (window.location.search) window.history.replaceState(null, "", "/browse");
  }

  function submitSearchForm(event: FormEvent) {
    event.preventDefault();
    window.clearTimeout(searchTimer.current);
    pushParams({ q: searchInput });
    setSearchEdit(null);
  }

  async function saveSearchAlert() {
    setSavingAlert(true);
    try {
      const response = await fetch("/api/alerts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: filters.q,
          kind: filters.kind,
          category: filters.category,
          building: filters.location,
        }),
      });
      if (response.status === 401) {
        pushToast("Sign in required", "Sign in to save alerts and receive notifications.", "info");
        router.push(`/sign-in?next=${encodeURIComponent(`/browse${window.location.search}`)}`);
        return;
      }
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Could not save alert.");
      pushToast("Saved search alert", "We will notify you in My Dashboard and email when matching items arrive.", "success");
    } catch (err) {
      pushToast("Alert failed", err instanceof Error ? err.message : "Could not save alert.", "error");
    } finally {
      setSavingAlert(false);
    }
  }

  return (
    <div className={styles.pageSurface}>
      <BrowseWarpBackground />
      <div className={styles.contentShell}>
        <PageHeader
          breadcrumbs={[{ label: "Home", href: "/" }, { label: "Browse items" }]}
          eyebrow={<><Search size={13} aria-hidden="true" /> Public Campus Board</>}
          title="Search lost & found belongings."
          subtitle="Filter by building, category, or keywords. Private ownership clues stay hidden and encrypted."
          actions={
            <>
              <button
                type="button"
                className={styles.buttonSecondary}
                disabled={savingAlert}
                onClick={saveSearchAlert}
              >
                <BellPlus size={15} aria-hidden="true" /> {savingAlert ? "Saving..." : "Save search alert"}
              </button>
              <Link className={styles.button} href="/report/lost">
                Report lost <ArrowRight size={14} />
              </Link>
            </>
          }
        />

        {/* Search bar & View switcher */}
        <form onSubmit={submitSearchForm} style={{ display: "grid", gap: 14, padding: 18, borderRadius: 20, background: "rgb(12 20 48 / 86%)", border: "1px solid var(--border-subtle)", marginBottom: 18 }}>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center" }}>
            <div style={{ position: "relative", flex: "1 1 280px" }}>
              <Search size={16} style={{ position: "absolute", left: 14, top: 14, color: "var(--text-muted)" }} aria-hidden="true" />
              <input
                type="search"
                aria-label="Search campus lost and found items"
                value={searchInput}
                onChange={(e) => editSearch(e.target.value)}
                placeholder="Search title, brand, building, reference code (LF-2026-...)..."
                style={{ width: "100%", minHeight: 44, padding: "0 14px 0 42px", borderRadius: 12, background: "var(--bg-deep)", border: "1px solid var(--border-subtle)", color: "var(--text-primary)", fontSize: 14 }}
              />
            </div>

            <button
              type="button"
              className={styles.buttonSecondary}
              aria-expanded={advancedOpen}
              onClick={() => setAdvancedOpen((o) => !o)}
            >
              <SlidersHorizontal size={15} aria-hidden="true" /> Filters {advancedOpen ? "−" : "+"}
            </button>

            <div role="group" aria-label="Board view layout" style={{ display: "inline-flex", padding: 4, borderRadius: 12, background: "var(--bg-deep)", border: "1px solid var(--border-subtle)", gap: 4 }}>
              {([
                ["grid", Grid3x3, "Grid"],
                ["list", List, "List"],
                ["map", MapPinned, "Map"],
              ] as const).map(([mode, Icon, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setViewMode(mode)}
                  aria-pressed={viewMode === mode}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    padding: "7px 12px",
                    borderRadius: 9,
                    border: 0,
                    cursor: "pointer",
                    fontSize: 12.5,
                    fontWeight: 620,
                    background: viewMode === mode ? "var(--accent-azure)" : "transparent",
                    color: viewMode === mode ? "#060b1f" : "var(--text-muted)",
                  }}
                >
                  <Icon size={14} aria-hidden="true" /> {label}
                </button>
              ))}
            </div>
          </div>

          {/* Category Filter Chips */}
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            <button
              type="button"
              aria-pressed={!filters.category}
              onClick={() => pushParams({ category: "" })}
              style={{
                padding: "6px 13px",
                borderRadius: 999,
                border: `1px solid ${!filters.category ? "var(--accent-azure)" : "var(--border-subtle)"}`,
                background: !filters.category ? "rgb(58 179 248 / 18%)" : "rgb(17 28 64 / 72%)",
                color: !filters.category ? "#fff" : "var(--text-muted)",
                fontSize: 12.5,
                fontWeight: 620,
                whiteSpace: "nowrap",
                cursor: "pointer",
              }}
            >
              All categories
            </button>
            {(catalog?.categories ?? itemCategories).map((name) => {
              const { color } = getCategoryMeta(name);
              const active = filters.category === name;
              return (
                <button
                  key={name}
                  type="button"
                  aria-pressed={active}
                  onClick={() => pushParams({ category: active ? "" : name })}
                  style={{
                    padding: "6px 13px",
                    borderRadius: 999,
                    border: `1px solid ${active ? color : "var(--border-subtle)"}`,
                    background: active ? `${color}28` : "rgb(17 28 64 / 72%)",
                    color: active ? "#fff" : "var(--text-muted)",
                    fontSize: 12.5,
                    fontWeight: 620,
                    whiteSpace: "nowrap",
                    cursor: "pointer",
                  }}
                >
                  {name}
                </button>
              );
            })}
          </div>

          {advancedOpen && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(175px, 1fr))", gap: 12, paddingTop: 12, borderTop: "1px solid var(--border-subtle)" }}>
              <label style={{ display: "grid", gap: 6, fontSize: 12.5, color: "var(--text-muted)" }}>
                Report type
                <select value={filters.kind} onChange={(e) => pushParams({ kind: e.target.value })} style={{ minHeight: 40, borderRadius: 10, background: "var(--bg-deep)", border: "1px solid var(--border-subtle)", color: "var(--text-primary)", padding: "0 10px" }}>
                  <option value="">Lost &amp; Found</option>
                  <option value="found">Found only</option>
                  <option value="lost">Lost only</option>
                </select>
              </label>

              <label style={{ display: "grid", gap: 6, fontSize: 12.5, color: "var(--text-muted)" }}>
                Campus building
                <select value={filters.location} onChange={(e) => pushParams({ location: e.target.value })} style={{ minHeight: 40, borderRadius: 10, background: "var(--bg-deep)", border: "1px solid var(--border-subtle)", color: "var(--text-primary)", padding: "0 10px" }}>
                  <option value="">All buildings</option>
                  {filters.location && !(catalog?.locations ?? [...campusLocations]).includes(filters.location) && (
                    <option value={filters.location}>{filters.location}</option>
                  )}
                  {(catalog?.locations ?? campusLocations).map((loc) => <option key={loc} value={loc}>{loc}</option>)}
                </select>
              </label>

              <label style={{ display: "grid", gap: 6, fontSize: 12.5, color: "var(--text-muted)" }}>
                Timeframe
                <select value={filters.from} onChange={(e) => pushParams({ from: e.target.value })} style={{ minHeight: 40, borderRadius: 10, background: "var(--bg-deep)", border: "1px solid var(--border-subtle)", color: "var(--text-primary)", padding: "0 10px" }}>
                  <option value="">Any date</option>
                  <option value={presetFromDate("today")}>Today (24h)</option>
                  <option value={presetFromDate("week")}>This week (7d)</option>
                  <option value={presetFromDate("month")}>This month (30d)</option>
                </select>
              </label>

              <label style={{ display: "grid", gap: 6, fontSize: 12.5, color: "var(--text-muted)" }}>
                Sort order
                <select value={filters.sort} onChange={(e) => pushParams({ sort: e.target.value })} style={{ minHeight: 40, borderRadius: 10, background: "var(--bg-deep)", border: "1px solid var(--border-subtle)", color: "var(--text-primary)", padding: "0 10px" }}>
                  <option value="newest">Newest first</option>
                  <option value="oldest">Oldest first</option>
                </select>
              </label>

              <div style={{ display: "flex", alignItems: "flex-end" }}>
                <button
                  type="button"
                  onClick={resetFilters}
                  className={styles.buttonQuiet}
                >
                  <RotateCcw size={14} aria-hidden="true" /> Reset filters
                </button>
              </div>
            </div>
          )}
          {catalogError && (
            <p role="status" style={{ margin: 0, color: "var(--text-muted)", fontSize: 13 }}>
              {catalogError} <button type="button" className={styles.buttonQuiet} onClick={retryCatalog}>Reload filter options</button>
            </p>
          )}
        </form>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14, fontSize: 13, color: "var(--text-muted)" }}>
          <span>{loading ? "Searching campus records..." : `${total.toLocaleString()} public items matching filters`}</span>
          {filters.location && <span>Filtered by building: <strong style={{ color: "#bee6fc" }}>{filters.location}</strong></span>}
        </div>

        {viewMode === "map" ? (
          <CampusMapExplorer
            embedded
            itemQuery={mapItemQuery}
            selectedBuildingFilter={filters.location}
            onSelectBuildingName={(name) => pushParams({ location: name })}
          />
        ) : loading ? (
          <div className={styles.grid}>
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
          </div>
        ) : error ? (
          <EmptyState title="Campus board error" description={error} actionLabel="Try again" onAction={() => setAttempt((current) => current + 1)} />
        ) : items.length === 0 ? (
          <EmptyState
            title="No matching items found"
            description="Try widening your search terms or clearing active building and date filters."
            actionLabel="Reset all filters"
            onAction={resetFilters}
          />
        ) : viewMode === "list" ? (
          <div style={{ display: "grid", gap: 10 }}>
            {items.map((item) => (
              <div
                key={item.id}
                className={`campus-spotlight ${styles.browseListRow}`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={item.imageUrl || item.illustrationUrl}
                  alt={item.title}
                  width={92}
                  height={66}
                  style={{ width: 92, height: 66, objectFit: "cover", borderRadius: 12 }}
                />
                <div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", marginBottom: 4 }}>
                    <StatusChip status={item.kind} />
                    <CategoryBadge category={item.category} />
                    <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>{item.referenceCode}</span>
                  </div>
                  <Link href={`/items/${item.id}`} style={{ fontSize: 16, fontWeight: 650, color: "var(--text-primary)" }}>
                    <HighlightMatch text={item.title} query={filters.q} />
                  </Link>
                  <div style={{ fontSize: 12.5, color: "var(--text-muted)", marginTop: 4, display: "flex", gap: 12, flexWrap: "wrap" }}>
                    <span><MapPin size={12} style={{ display: "inline" }} /> {item.building}</span>
                    <span><CalendarDays size={12} style={{ display: "inline" }} /> {new Date(item.occurredAt).toLocaleDateString()}</span>
                  </div>
                </div>
                <div className={styles.browseListActions}>
                  <button type="button" className={styles.buttonQuiet} onClick={() => setPreviewItem(item)}>Preview</button>
                  <Link className={styles.buttonSecondary} href={`/items/${item.id}`}>Open</Link>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className={styles.grid}>
            {items.map((item) => (
              <ItemCard
                key={item.id}
                item={item}
                query={filters.q}
                onQuickPreview={(selected) => setPreviewItem(selected)}
              />
            ))}
          </div>
        )}

        {pages > 1 && viewMode !== "map" && (
          <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: 14, marginTop: 28 }}>
            <button type="button" className={styles.buttonSecondary} disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
              <ArrowLeft size={14} /> Previous
            </button>
            <span style={{ fontSize: 13, color: "var(--text-muted)" }}>Page {page} of {pages}</span>
            <button type="button" className={styles.buttonSecondary} disabled={page >= pages} onClick={() => setPage((p) => Math.min(pages, p + 1))}>
              Next <ArrowRight size={14} />
            </button>
          </div>
        )}

        <DialogModal open={Boolean(previewItem)} title={previewItem?.title ?? "Item Quick Preview"} onClose={() => setPreviewItem(null)}>
          {previewItem && (
            <div style={{ display: "grid", gap: 14 }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={previewItem.imageUrl || previewItem.illustrationUrl}
                alt={previewItem.title}
                style={{ width: "100%", height: 220, objectFit: "cover", borderRadius: 14 }}
              />
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                <StatusChip status={previewItem.kind} />
                <StatusChip status={previewItem.status} />
                <CategoryBadge category={previewItem.category} />
              </div>
              <p style={{ margin: 0, fontSize: 14.5, lineHeight: 1.6, color: "var(--text-primary)" }}>{previewItem.description}</p>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 200px), 1fr))", gap: 8, fontSize: 13, color: "var(--text-muted)", padding: 12, borderRadius: 12, background: "var(--bg-deep)" }}>
                <div><strong>Reference:</strong> {previewItem.referenceCode}</div>
                <div><strong>Building:</strong> {previewItem.building}</div>
                <div><strong>Brand:</strong> {previewItem.brand ?? "Unspecified"}</div>
                <div><strong>Color:</strong> {previewItem.color ?? "Unspecified"}</div>
              </div>
              <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
                <button type="button" className={styles.buttonSecondary} onClick={() => setPreviewItem(null)}>Close</button>
                <Link className={styles.button} href={`/items/${previewItem.id}`} onClick={() => setPreviewItem(null)}>
                  View dossier {previewItem.kind === "found" ? "& Claim" : ""} <ArrowRight size={14} />
                </Link>
              </div>
            </div>
          )}
        </DialogModal>
      </div>
    </div>
  );
}
