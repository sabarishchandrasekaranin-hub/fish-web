"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Download, Eye, GitCompareArrows, Printer, Search, Tag } from "lucide-react";
import { hasPermission } from "@/lib/campus/permissions";
import type { UnifiedSubmission, UserRole } from "@/lib/campus/types";
import { getInboxItemStatusOptions, ITEM_STATUS_LABELS } from "@/lib/campus/workflow";
import { useToast } from "@/components/ui/ToastProvider";
import { DialogModal, SpotlightCard, StatusChip } from "@/components/ui/CampusUI";
import styles from "@/components/sites/campus-lost-found/Campus.module.css";

interface StaffMember { id: string; name: string; role: string }

const TYPE_OPTIONS = [
  ["", "All submissions"],
  ["lost_report", "Lost reports"],
  ["found_report", "Found reports"],
  ["claim", "Claims"],
  ["help_message", "Help desk"],
  ["signup", "Sign-ups"],
  ["alert_subscription", "Alerts"],
] as const;

export function ManageSubmissionsTab({ userRole }: { userRole: UserRole }) {
  const { pushToast } = useToast();
  const [submissions, setSubmissions] = useState<UnifiedSubmission[]>([]);
  const [staffRoster, setStaffRoster] = useState<StaffMember[]>([]);
  const [filterType, setFilterType] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [search, setSearch] = useState("");
  const [selectedUids, setSelectedUids] = useState<string[]>([]);
  const [activeRow, setActiveRow] = useState<UnifiedSubmission | null>(null);
  const [compareOpen, setCompareOpen] = useState(false);
  const [compareLostId, setCompareLostId] = useState("");
  const [compareFoundId, setCompareFoundId] = useState("");
  const [noteInput, setNoteInput] = useState("");
  const [tagInput, setTagInput] = useState("");
  const [shelfInput, setShelfInput] = useState("");
  const [unmaskReason, setUnmaskReason] = useState("");
  const [unmaskedLines, setUnmaskedLines] = useState<string[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [pageCount, setPageCount] = useState(1);
  const canOperate = hasPermission(userRole, "items:operate");
  const canAssign = hasPermission(userRole, "submissions:assign");
  const statusOptions = activeRow ? getInboxItemStatusOptions(activeRow.status) : [];

  const loadInbox = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    const params = new URLSearchParams({ page: String(page) });
    if (filterType) params.set("type", filterType);
    if (filterStatus) params.set("status", filterStatus);
    if (search.trim()) params.set("q", search.trim());
    try {
      const res = await fetch(`/api/manage/submissions?${params.toString()}`, { cache: "no-store", signal });
      const data = (await res.json()) as { submissions?: UnifiedSubmission[]; staffRoster?: StaffMember[]; page?: number; pageCount?: number; error?: string };
      if (!res.ok) throw new Error(data.error ?? "Failed to load submissions.");
      if (signal?.aborted) return;
      const rows = data.submissions ?? [];
      setSubmissions(rows);
      setStaffRoster(data.staffRoster ?? []);
      setPage(data.page ?? 1);
      setPageCount(data.pageCount ?? 1);
      setActiveRow((current) => current ? rows.find((row) => row.uid === current.uid) ?? null : null);
    } catch (err) {
      if (!signal?.aborted) pushToast("Inbox error", err instanceof Error ? err.message : "Could not load submissions.", "error");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [filterStatus, filterType, page, pushToast, search]);

  useEffect(() => {
    const controller = new AbortController();
    const t = window.setTimeout(() => { void loadInbox(controller.signal); }, 150);
    return () => {
      window.clearTimeout(t);
      controller.abort();
    };
  }, [loadInbox]);

  const lostChoices = useMemo(() => submissions.filter((s) => s.submissionType === "lost_report"), [submissions]);
  const foundChoices = useMemo(() => submissions.filter((s) => s.submissionType === "found_report"), [submissions]);
  const compareLost = lostChoices.find((s) => s.id === compareLostId) ?? lostChoices[0] ?? null;
  const compareFound = foundChoices.find((s) => s.id === compareFoundId) ?? foundChoices[0] ?? null;

  function applySavedView(view: "all" | "urgent_help" | "expired" | "claims" | "signups") {
    changePage(1);
    if (view === "all") { setFilterType(""); setFilterStatus(""); }
    else if (view === "urgent_help") { setFilterType("help_message"); setFilterStatus(""); }
    else if (view === "expired") { setFilterType("found_report"); setFilterStatus("expired"); }
    else if (view === "claims") { setFilterType("claim"); setFilterStatus(""); }
    else if (view === "signups") { setFilterType("signup"); setFilterStatus(""); }
  }

  function changePage(target: number) {
    setSelectedUids([]);
    setPage(target);
  }

  async function runBulk(bulkAction: string) {
    if (!selectedUids.length) return;
    const res = await fetch("/api/manage/submissions", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ uids: selectedUids, bulkAction }),
    });
    const data = (await res.json()) as { updated?: number; error?: string };
    if (!res.ok) {
      pushToast("Bulk action blocked", data.error ?? "Permission denied.", "error");
      return;
    }
    setSelectedUids([]);
    pushToast("Bulk update complete", `Updated ${data.updated ?? 0} submission(s).`, "success");
    await loadInbox();
  }

  async function updateRow(payload: Record<string, unknown>) {
    if (!activeRow) return;
    const res = await fetch("/api/manage/submissions", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ uid: activeRow.uid, ...payload }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      pushToast("Update failed", data.error ?? "Action not permitted.", "error");
      return;
    }
    setNoteInput("");
    setTagInput("");
    pushToast("Submission updated", `${activeRow.referenceCode} updated.`, "success");
    await loadInbox();
  }

  async function unmaskDetails(event: FormEvent) {
    event.preventDefault();
    if (!activeRow) return;
    const targetType = activeRow.submissionType === "claim" ? "claim" : "item";
    const res = await fetch("/api/manage/unmask", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ targetType, targetId: activeRow.id, reason: unmaskReason }),
    });
    const data = (await res.json()) as { unmasked?: string[]; error?: string };
    if (!res.ok || !data.unmasked) {
      pushToast("Unmask denied", data.error ?? "Insufficient permissions or brief reason.", "error");
      return;
    }
    setUnmaskedLines(data.unmasked);
    setUnmaskReason("");
    pushToast("Details revealed & audited", "Access reason logged to audit ledger.", "info");
  }

  function exportUrl(format: "csv" | "xlsx" | "pdf") {
    const params = new URLSearchParams({ scope: "submissions", format });
    if (filterType) params.set("type", filterType);
    if (filterStatus) params.set("status", filterStatus);
    if (search.trim()) params.set("q", search.trim());
    return `/api/manage/export?${params.toString()}`;
  }

  return (
    <div style={{ display: "grid", gap: 18 }}>
      {/* Saved Views & Export Bar */}
      <SpotlightCard style={{ padding: 18, display: "grid", gap: 14 }}>
        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            <button type="button" className={styles.buttonQuiet} onClick={() => applySavedView("all")}>Saved: All</button>
            <button type="button" className={styles.buttonQuiet} onClick={() => applySavedView("claims")}>Saved: Claims Queue</button>
            <button type="button" className={styles.buttonQuiet} onClick={() => applySavedView("urgent_help")}>Saved: Help Inbox</button>
            <button type="button" className={styles.buttonQuiet} onClick={() => applySavedView("expired")}>Saved: Aged Found</button>
            <button type="button" className={styles.buttonQuiet} onClick={() => applySavedView("signups")}>Saved: Sign-ups</button>
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            <button type="button" className={styles.buttonSecondary} onClick={() => setCompareOpen(true)}>
              <GitCompareArrows size={14} /> Side-by-side compare
            </button>
            {hasPermission(userRole, "submissions:export") && (
              <>
                <a className={styles.buttonSecondary} href={exportUrl("csv")} download><Download size={14} /> CSV</a>
                <a className={styles.buttonSecondary} href={exportUrl("xlsx")} download><Download size={14} /> XLSX</a>
                <a className={styles.buttonSecondary} href={exportUrl("pdf")} download><Download size={14} /> PDF</a>
              </>
            )}
            <button type="button" className={styles.buttonQuiet} onClick={() => window.print()}>
              <Printer size={14} /> Print
            </button>
          </div>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
          <div style={{ position: "relative", flex: "1 1 240px" }}>
            <Search size={15} style={{ position: "absolute", left: 12, top: 13, color: "var(--text-muted)" }} aria-hidden="true" />
            <input
              type="search"
              aria-label="Search submissions inbox"
              value={search}
              onChange={(e) => { setSearch(e.target.value); changePage(1); }}
              placeholder="Search ref code, item title, submitter, building..."
              style={{ width: "100%", minHeight: 40, padding: "0 12px 0 36px", borderRadius: 10, background: "var(--bg-deep)", border: "1px solid var(--border-subtle)", color: "var(--text-primary)", fontSize: 13.5 }}
            />
          </div>
          <select aria-label="Filter submission type" value={filterType} onChange={(e) => { setFilterType(e.target.value); changePage(1); }} style={{ minHeight: 40, padding: "0 12px", borderRadius: 10, background: "var(--bg-deep)", border: "1px solid var(--border-subtle)", color: "var(--text-primary)", fontSize: 13 }}>
            {TYPE_OPTIONS.map(([val, label]) => <option key={val} value={val}>{label}</option>)}
          </select>
          <input
            aria-label="Filter by status"
            value={filterStatus}
            onChange={(e) => { setFilterStatus(e.target.value); changePage(1); }}
            placeholder="Status (e.g., open, listed)"
            style={{ minHeight: 40, padding: "0 12px", borderRadius: 10, background: "var(--bg-deep)", border: "1px solid var(--border-subtle)", color: "var(--text-primary)", fontSize: 13, width: 170 }}
          />
        </div>

        {selectedUids.length > 0 && (
          <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", borderRadius: 12, background: "rgb(58 179 248 / 12%)", border: "1px solid rgb(58 179 248 / 32%)" }}>
            <span style={{ fontSize: 13, fontWeight: 620 }}>{selectedUids.length} selected</span>
            {canAssign && <button type="button" className={styles.buttonQuiet} onClick={() => runBulk("assign_self")}>Assign to me</button>}
            {canOperate && <button type="button" className={styles.buttonQuiet} onClick={() => runBulk("mark_expired")}>Mark expired</button>}
            {canOperate && <button type="button" className={styles.buttonQuiet} onClick={() => runBulk("resolve_help")}>Resolve help</button>}
          </div>
        )}
      </SpotlightCard>

      {/* Submissions Table */}
      <div className="campus-table-region" data-lenis-prevent>
        <table className="campus-table">
          <caption>All campus submissions across reports, claims, help desk, sign-ups, and saved alerts</caption>
          <thead>
            <tr>
              <th scope="col" style={{ width: 34 }}>Sel</th>
              <th scope="col">Reference</th>
              <th scope="col">Type</th>
              <th scope="col">Subject &amp; Submitter</th>
              <th scope="col">Building / Topic</th>
              <th scope="col">Status</th>
              <th scope="col">Details</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={7} style={{ color: "var(--text-muted)" }}>Loading submissions inbox...</td></tr>
            ) : submissions.length === 0 ? (
              <tr><td colSpan={7} style={{ color: "var(--text-muted)" }}>No submissions match your current filters.</td></tr>
            ) : (
              submissions.map((row) => (
                <tr key={row.uid}>
                  <td data-label="Select">
                    <input
                      type="checkbox"
                      aria-label={`Select ${row.referenceCode}`}
                      disabled={!canAssign && !canOperate}
                      checked={selectedUids.includes(row.uid)}
                      onChange={(e) => {
                        setSelectedUids((prev) => (e.target.checked ? [...prev, row.uid] : prev.filter((id) => id !== row.uid)));
                      }}
                    />
                  </td>
                  <th scope="row">{row.referenceCode}</th>
                  <td data-label="Type" style={{ fontSize: 12, color: "#bee6fc", textTransform: "capitalize" }}>
                    {row.submissionType.replace("_", " ")}
                  </td>
                  <td data-label="Subject">
                    <div style={{ fontWeight: 620 }}>{row.title}</div>
                    <div style={{ fontSize: 12, color: "var(--text-muted)" }}>{row.submitterName} · {row.submitterEmail}</div>
                  </td>
                  <td data-label="Building">{row.building ?? row.category ?? "—"}</td>
                  <td data-label="Status"><StatusChip status={row.status} /></td>
                  <td data-label="Inspect">
                    <button
                      type="button"
                      className={styles.buttonQuiet}
                      onClick={() => {
                        setActiveRow(row);
                        setShelfInput(row.fields.ShelfCode ?? "");
                        setUnmaskedLines(null);
                      }}
                    >
                      <Eye size={14} /> Inspect
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      {pageCount > 1 && (
        <nav aria-label="Submission pages" style={{ display: "flex", gap: 12, alignItems: "center" }}>
          <button type="button" className={styles.buttonQuiet} disabled={loading || page <= 1} onClick={() => changePage(page - 1)}>Previous</button>
          <span aria-live="polite">Page {page} of {pageCount}</span>
          <button type="button" className={styles.buttonQuiet} disabled={loading || page >= pageCount} onClick={() => changePage(page + 1)}>Next</button>
        </nav>
      )}

      {/* Submission Full Record Drawer / Dialog */}
      <DialogModal
        open={Boolean(activeRow)}
        title={activeRow ? `${activeRow.referenceCode} · ${activeRow.title}` : "Submission"}
        onClose={() => { setActiveRow(null); setUnmaskedLines(null); }}
      >
        {activeRow && (
          <div style={{ display: "grid", gap: 16 }}>
            {activeRow.photoUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={activeRow.photoUrl} alt={activeRow.title} style={{ width: "100%", height: 190, objectFit: "cover", borderRadius: 12 }} />
            )}
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              <StatusChip status={activeRow.status} />
              {activeRow.tags.map((t) => (
                <span key={t} style={{ padding: "3px 9px", borderRadius: 999, background: "rgb(138 111 215 / 20%)", color: "#c4b5fd", fontSize: 11.5 }}>
                  <Tag size={11} style={{ display: "inline", marginRight: 4 }} />{t}
                </span>
              ))}
            </div>
            <p style={{ margin: 0, fontSize: 14, color: "var(--text-primary)", lineHeight: 1.6 }}>{activeRow.summary}</p>

            {/* All user-entered fields */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 210px), 1fr))", gap: 8, padding: 12, borderRadius: 12, background: "var(--bg-deep)", fontSize: 12.5 }}>
              <div><span style={{ color: "var(--text-muted)" }}>Submitter:</span> <strong>{activeRow.submitterName}</strong></div>
              <div><span style={{ color: "var(--text-muted)" }}>Contact:</span> <strong>{activeRow.submitterEmail}</strong></div>
              {Object.entries(activeRow.fields).map(([k, v]) => (
                <div key={k}><span style={{ color: "var(--text-muted)" }}>{k}:</span> <strong>{v}</strong></div>
              ))}
            </div>

            {/* Private Details Masking & Reason-Logged Reveal */}
            {activeRow.privatePreview && (
              <div style={{ padding: 14, borderRadius: 12, background: "rgb(248 133 141 / 8%)", border: "1px solid rgb(248 133 141 / 28%)", display: "grid", gap: 10 }}>
                <div style={{ fontSize: 13, fontWeight: 650, color: "#f8858d" }}>Private Verification Details (Role-Masked)</div>
                {(unmaskedLines ?? activeRow.privatePreview).map((line, i) => (
                  <div key={i} style={{ padding: "7px 10px", borderRadius: 8, background: "var(--bg-deep)", fontSize: 13, fontFamily: unmaskedLines ? "inherit" : "monospace" }}>
                    {line}
                  </div>
                ))}
                {!unmaskedLines && hasPermission(userRole, "private:unmask") && (
                  <form onSubmit={unmaskDetails} style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <input
                      required
                      minLength={8}
                      value={unmaskReason}
                      onChange={(e) => setUnmaskReason(e.target.value)}
                      placeholder="Enter audit reason to unmask (8+ chars)..."
                      style={{ flex: "1 1 200px", minHeight: 36, padding: "0 10px", borderRadius: 8, background: "var(--bg-deep)", border: "1px solid var(--border-subtle)", color: "var(--text-primary)", fontSize: 12.5 }}
                    />
                    <button type="submit" className={styles.buttonSecondary}>Unmask &amp; Log Audit</button>
                  </form>
                )}
              </div>
            )}

            {/* Staff Controls: Shelf Code, Assignee, Tags, Internal Notes */}
            {activeRow.submissionType !== "signup" && activeRow.submissionType !== "alert_subscription" && (
              <div style={{ display: "grid", gap: 10, paddingTop: 10, borderTop: "1px solid var(--border-subtle)" }}>
                {(activeRow.submissionType === "found_report" || activeRow.submissionType === "lost_report") && hasPermission(userRole, "items:operate") && (
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <input value={shelfInput} onChange={(e) => setShelfInput(e.target.value)} placeholder="Shelf code (e.g. SH-ML-04)" style={{ minHeight: 36, padding: "0 10px", borderRadius: 8, background: "var(--bg-deep)", border: "1px solid var(--border-subtle)", color: "var(--text-primary)", fontSize: 13 }} />
                    <button type="button" className={styles.buttonSecondary} onClick={() => updateRow({ shelfCode: shelfInput })}>Save shelf</button>
                    <select aria-label="Assigned officer" value={activeRow.assigneeId ?? ""} onChange={(e) => updateRow({ assigneeId: e.target.value })} style={{ minHeight: 36, padding: "0 10px", borderRadius: 8, background: "var(--bg-deep)", border: "1px solid var(--border-subtle)", color: "var(--text-primary)", fontSize: 13 }}>
                      <option value="">Assign officer...</option>
                      {staffRoster.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.role})</option>)}
                    </select>
                    {statusOptions.length > 0 && (
                      <select aria-label="Update report status" value="" onChange={(e) => updateRow({ status: e.target.value })}>
                        <option value="" disabled>Change status</option>
                        {statusOptions.map((status) => <option key={status} value={status}>{ITEM_STATUS_LABELS[status]}</option>)}
                      </select>
                    )}
                  </div>
                )}

                {activeRow.submissionType === "help_message" && (
                  <div style={{ display: "flex", gap: 8 }}>
                    {(["open", "in_progress", "resolved"] as const).map((st) => (
                      <button key={st} type="button" className={styles.buttonQuiet} onClick={() => updateRow({ status: st })}>
                        Set {st.replace("_", " ")}
                      </button>
                    ))}
                  </div>
                )}

                {hasPermission(userRole, "submissions:notes") && (
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <input value={noteInput} onChange={(e) => setNoteInput(e.target.value)} placeholder="Add internal note..." style={{ flex: "1 1 180px", minHeight: 36, padding: "0 10px", borderRadius: 8, background: "var(--bg-deep)", border: "1px solid var(--border-subtle)", color: "var(--text-primary)", fontSize: 13 }} />
                    <button type="button" className={styles.buttonSecondary} onClick={() => updateRow({ note: noteInput })}>Add note</button>
                    <input value={tagInput} onChange={(e) => setTagInput(e.target.value)} placeholder="Tag..." style={{ width: 110, minHeight: 36, padding: "0 10px", borderRadius: 8, background: "var(--bg-deep)", border: "1px solid var(--border-subtle)", color: "var(--text-primary)", fontSize: 13 }} />
                    <button type="button" className={styles.buttonQuiet} onClick={() => updateRow({ tag: tagInput })}>+ Tag</button>
                  </div>
                )}

                {activeRow.notes.length > 0 && (
                  <div style={{ display: "grid", gap: 6 }}>
                    <strong style={{ fontSize: 12.5, color: "var(--text-muted)" }}>Internal Notes</strong>
                    {activeRow.notes.map((n, i) => (
                      <div key={i} style={{ padding: "8px 10px", borderRadius: 8, background: "var(--bg-deep)", fontSize: 12.5 }}>
                        <span style={{ color: "#3ab3f8", fontWeight: 620 }}>{n.authorName}: </span>
                        <span>{n.body}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </DialogModal>

      {/* Lost vs Found Side-by-Side Comparison Modal */}
      <DialogModal open={compareOpen} title="Side-by-Side Lost vs. Found Comparison" onClose={() => setCompareOpen(false)}>
        <div style={{ display: "grid", gap: 14 }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 220px), 1fr))", gap: 12 }}>
            <select value={compareLost?.id ?? ""} onChange={(e) => setCompareLostId(e.target.value)} style={{ minHeight: 38, borderRadius: 10, background: "var(--bg-deep)", border: "1px solid var(--border-subtle)", color: "var(--text-primary)", padding: "0 10px" }}>
              {lostChoices.map((c) => <option key={c.id} value={c.id}>{c.referenceCode} · {c.title}</option>)}
            </select>
            <select value={compareFound?.id ?? ""} onChange={(e) => setCompareFoundId(e.target.value)} style={{ minHeight: 38, borderRadius: 10, background: "var(--bg-deep)", border: "1px solid var(--border-subtle)", color: "var(--text-primary)", padding: "0 10px" }}>
              {foundChoices.map((c) => <option key={c.id} value={c.id}>{c.referenceCode} · {c.title}</option>)}
            </select>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 220px), 1fr))", gap: 12 }}>
            {[compareLost, compareFound].map((side, idx) =>
              side ? (
                <div key={side.uid} style={{ padding: 14, borderRadius: 14, background: "var(--bg-deep)", border: "1px solid var(--border-subtle)", display: "grid", gap: 8 }}>
                  <span style={{ fontSize: 11.5, fontWeight: 700, color: idx === 0 ? "#f8858d" : "#2dd4bf" }}>
                    {idx === 0 ? "LOST REPORT" : "FOUND ITEM"} · {side.referenceCode}
                  </span>
                  {side.photoUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={side.photoUrl} alt={side.title} style={{ width: "100%", height: 130, objectFit: "cover", borderRadius: 10 }} />
                  )}
                  <strong style={{ fontSize: 14.5 }}>{side.title}</strong>
                  <p style={{ margin: 0, fontSize: 12.5, color: "var(--text-muted)" }}>{side.summary}</p>
                  <div style={{ fontSize: 12, color: "#bee6fc" }}>Building: {side.building} · Brand: {side.fields.Brand}</div>
                </div>
              ) : (
                <div key={idx} style={{ padding: 14, color: "var(--text-muted)" }}>No item in this category yet.</div>
              ),
            )}
          </div>
        </div>
      </DialogModal>
    </div>
  );
}
