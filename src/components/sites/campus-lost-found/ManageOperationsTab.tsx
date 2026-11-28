"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, CheckCircle2, KeyRound, PackageCheck, ShieldAlert, XCircle } from "lucide-react";
import { hasPermission } from "@/lib/campus/permissions";
import { CAMPUS_BUILDINGS } from "@/lib/campus/buildings";
import type { UserRole } from "@/lib/campus/types";
import { useToast } from "@/components/ui/ToastProvider";
import { ConfettiBurst } from "@/components/ui/ConfettiBurst";
import { DialogModal, SpotlightCard, StatusChip } from "@/components/ui/CampusUI";
import styles from "@/components/sites/campus-lost-found/Campus.module.css";

interface OpsSnapshot {
  claims: Array<{
    id: string; referenceCode: string; status: string; verificationScore: number | null;
    reviewNote: string | null; itemTitle: string; itemRef: string; itemBuilding: string; claimantName: string;
  }>;
  matches: Array<{
    id: string; score: number; reasons: string[]; state: string;
    first: { referenceCode: string; title: string; kind: string; building: string } | null;
    second: { referenceCode: string; title: string; kind: string; building: string } | null;
  }>;
  handovers: Array<{
    id: string; status: string; scheduledAt: string; custodyLocation: string;
    acknowledged: boolean; itemTitle: string; itemRef: string; claimantName: string; assignedOfficer: string;
  }>;
  ageing: Array<{ id: string; referenceCode: string; title: string; category: string; building: string; ageDays: number }>;
  disposals: Array<{ id: string; itemTitle: string; reason: string; status: string; approvalCount: number }>;
  officers: Array<{ id: string; name: string; email: string; role: string }>;
}

export function ManageOperationsTab({ userRole }: { userRole: UserRole }) {
  const { pushToast } = useToast();
  const [ops, setOps] = useState<OpsSnapshot | null>(null);
  const [otpInputs, setOtpInputs] = useState<Record<string, string>>({});
  const [scheduleClaimId, setScheduleClaimId] = useState<string | null>(null);
  const [scheduleLocation, setScheduleLocation] = useState<string>(CAMPUS_BUILDINGS[2].name);
  const [scheduleOfficerId, setScheduleOfficerId] = useState("");
  const [unmaskedClaimId, setUnmaskedClaimId] = useState<string | null>(null);
  const [unmaskedAnswers, setUnmaskedAnswers] = useState<string[] | null>(null);
  const [unmaskReason, setUnmaskReason] = useState("");
  const [celebrate, setCelebrate] = useState(false);

  const refresh = useCallback(async () => {
    const res = await fetch("/api/manage/operations", { cache: "no-store" });
    if (res.ok) {
      const data = (await res.json()) as OpsSnapshot;
      setOps(data);
      if (!scheduleOfficerId && data.officers[0]) setScheduleOfficerId(data.officers[0].id);
    }
  }, [scheduleOfficerId]);

  useEffect(() => {
    const t = window.setTimeout(() => { void refresh(); }, 0);
    return () => window.clearTimeout(t);
  }, [refresh]);

  async function reviewClaim(claimId: string, decision: "under_review" | "approve" | "reject" | "verification_required", note = "") {
    const res = await fetch(`/api/admin/claims/${claimId}/review`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ decision, note }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      pushToast("Review blocked", data.error ?? "Could not update claim.", "error");
      return;
    }
    pushToast("Claim updated", `Decision '${decision}' recorded.`, "success");
    await refresh();
  }

  async function scheduleHandover() {
    if (!scheduleClaimId) return;
    const when = new Date(Date.now() + 10 * 60_000).toISOString();
    const res = await fetch(`/api/claims/${scheduleClaimId}/handover`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        scheduledAt: when,
        custodyLocation: scheduleLocation,
        securityId: scheduleOfficerId || undefined,
      }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      pushToast("Scheduling failed", data.error ?? "Check claim status.", "error");
      return;
    }
    setScheduleClaimId(null);
    pushToast("Handover scheduled", "Claimant notified to reveal their 6-digit QR pass.", "success");
    await refresh();
  }

  async function confirmOtp(handoverId: string) {
    const otp = (otpInputs[handoverId] ?? "").trim();
    const res = await fetch(`/api/handovers/${handoverId}/confirm`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ otp }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      pushToast("OTP rejected", data.error ?? "Invalid or unacknowledged code.", "error");
      return;
    }
    setCelebrate(true);
    pushToast("Item returned cleanly", "Custody ledger updated to Collected.", "success");
    await refresh();
  }

  async function updateMatch(matchId: string, state: "linked" | "dismissed") {
    const res = await fetch(`/api/admin/matches/${matchId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ state }),
    });
    if (res.ok) {
      pushToast("Match updated", `Marked as ${state}.`, "info");
      await refresh();
    }
  }

  async function requestDisposal(itemId: string) {
    const res = await fetch("/api/admin/disposals", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ itemId, reason: "Exceeded 180-day campus retention policy without claim." }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) pushToast("Disposal error", data.error ?? "Blocked.", "error");
    else pushToast("Disposal queued", "Requires dual admin/manager approval.", "success");
    await refresh();
  }

  async function actDisposal(disposalId: string, action: "approve" | "reject" | "complete") {
    const res = await fetch(`/api/admin/disposals/${disposalId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) pushToast("Disposal action error", data.error ?? "Forbidden.", "error");
    else pushToast("Disposal updated", `Action ${action} saved.`, "success");
    await refresh();
  }

  async function revealClaimAnswers() {
    if (!unmaskedClaimId) return;
    const res = await fetch("/api/manage/unmask", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ targetType: "claim", targetId: unmaskedClaimId, reason: unmaskReason }),
    });
    const data = (await res.json()) as { unmasked?: string[]; error?: string };
    if (!res.ok || !data.unmasked) {
      pushToast("Unmask error", data.error ?? "Provide valid 8+ character reason.", "error");
      return;
    }
    setUnmaskedAnswers(data.unmasked);
    setUnmaskReason("");
  }

  if (!ops) return <div className="campus-skeleton" style={{ height: 320 }} />;

  return (
    <div style={{ display: "grid", gap: 24 }}>
      <ConfettiBurst active={celebrate} />

      {/* Claims Verification & Approval Queue */}
      <SpotlightCard style={{ padding: 22 }}>
        <h2 style={{ margin: "0 0 14px", fontSize: 19, fontWeight: 670 }}>Claims Verification &amp; Handover Scheduling</h2>
        <div style={{ display: "grid", gap: 12 }}>
          {ops.claims.map((c) => (
            <div key={c.id} style={{ padding: 14, borderRadius: 14, background: "var(--bg-deep)", border: "1px solid var(--border-subtle)", display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 12, alignItems: "center" }}>
              <div>
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <strong style={{ color: "#3ab3f8", fontSize: 12.5 }}>{c.referenceCode}</strong>
                  <StatusChip status={c.status} />
                  {c.verificationScore !== null && (
                    <span style={{ fontSize: 12, color: "#2dd4bf", fontWeight: 650 }}>Match Score: {c.verificationScore}%</span>
                  )}
                </div>
                <div style={{ fontSize: 14.5, fontWeight: 620, marginTop: 4 }}>{c.itemTitle} ({c.itemRef})</div>
                <div style={{ fontSize: 12.5, color: "var(--text-muted)" }}>Claimant: {c.claimantName} · Building: {c.itemBuilding}</div>
              </div>

              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                {hasPermission(userRole, "private:unmask") && (
                  <button type="button" className={styles.buttonQuiet} onClick={() => { setUnmaskedClaimId(c.id); setUnmaskedAnswers(null); }}>
                    Inspect private clues
                  </button>
                )}
                {["submitted", "under_review", "verification_required"].includes(c.status) && hasPermission(userRole, "claims:review") && (
                  <>
                    <button type="button" className={styles.buttonQuiet} onClick={() => reviewClaim(c.id, "verification_required", "Need serial or pouch detail.")}>
                      Ask more info
                    </button>
                    {hasPermission(userRole, "claims:approve") && (
                      <button type="button" className={styles.button} onClick={() => reviewClaim(c.id, "approve", "Ownership verified.")}>
                        <Check size={14} /> Approve
                      </button>
                    )}
                    <button type="button" className={styles.buttonQuiet} onClick={() => reviewClaim(c.id, "reject", "Answers did not match item logs.")}>
                      <XCircle size={14} /> Reject
                    </button>
                  </>
                )}
                {c.status === "approved" && hasPermission(userRole, "claims:review") && (
                  <button type="button" className={styles.button} onClick={() => setScheduleClaimId(c.id)}>
                    <PackageCheck size={14} /> Schedule handover
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </SpotlightCard>

      {/* Active Handovers OTP Confirmation */}
      <SpotlightCard style={{ padding: 22 }}>
        <h2 style={{ margin: "0 0 14px", fontSize: 19, fontWeight: 670 }}>Supervised Desk Handovers (6-Digit OTP)</h2>
        <div style={{ display: "grid", gap: 10 }}>
          {ops.handovers.filter((h) => h.status === "scheduled").map((h) => (
            <div key={h.id} style={{ padding: 14, borderRadius: 14, background: "var(--bg-deep)", border: "1px solid var(--border-subtle)", display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 12, alignItems: "center" }}>
              <div>
                <div style={{ fontSize: 14, fontWeight: 640 }}>{h.itemTitle} ({h.itemRef})</div>
                <div style={{ fontSize: 12.5, color: "var(--text-muted)" }}>
                  Claimant: {h.claimantName} · {h.custodyLocation} · {h.acknowledged ? "Acknowledged" : "Awaiting acknowledgment"}
                </div>
              </div>
              {hasPermission(userRole, "handovers:confirm") && (
                <div style={{ display: "flex", gap: 8 }}>
                  <input
                    maxLength={6}
                    placeholder="6-digit OTP"
                    value={otpInputs[h.id] ?? ""}
                    onChange={(e) => setOtpInputs((p) => ({ ...p, [h.id]: e.target.value }))}
                    style={{ width: 120, minHeight: 38, padding: "0 10px", borderRadius: 10, background: "var(--surface-card)", border: "1px solid var(--border-subtle)", color: "var(--text-primary)" }}
                  />
                  <button type="button" className={styles.button} onClick={() => confirmOtp(h.id)}>
                    <KeyRound size={14} /> Confirm return
                  </button>
                </div>
              )}
            </div>
          ))}
          {ops.handovers.filter((h) => h.status === "scheduled").length === 0 && (
            <p style={{ margin: 0, fontSize: 13.5, color: "var(--text-muted)" }}>No pending scheduled handovers right now.</p>
          )}
        </div>
      </SpotlightCard>

      {/* Matches & Ageing Queue */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 20 }}>
        <SpotlightCard style={{ padding: 20 }}>
          <h2 style={{ margin: "0 0 12px", fontSize: 18 }}>Matches Queue</h2>
          <div style={{ display: "grid", gap: 10 }}>
            {ops.matches.slice(0, 6).map((m) => (
              <div key={m.id} style={{ padding: 12, borderRadius: 12, background: "var(--bg-deep)", border: "1px solid var(--border-subtle)" }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 4 }}>
                  <strong style={{ color: "#2dd4bf" }}>{m.score}% similarity</strong>
                  <StatusChip status={m.state} />
                </div>
                <div style={{ fontSize: 13.5, fontWeight: 600 }}>{m.first?.title} ↔ {m.second?.title}</div>
                <div style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 8 }}>{m.reasons.join(" · ")}</div>
                {hasPermission(userRole, "matches:manage") && m.state === "suggested" && (
                  <div style={{ display: "flex", gap: 8 }}>
                    <button type="button" className={styles.buttonQuiet} onClick={() => updateMatch(m.id, "linked")}>Link match</button>
                    <button type="button" className={styles.buttonQuiet} onClick={() => updateMatch(m.id, "dismissed")}>Dismiss</button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </SpotlightCard>

        <SpotlightCard style={{ padding: 20 }}>
          <h2 style={{ margin: "0 0 12px", fontSize: 18, display: "flex", alignItems: "center", gap: 8 }}>
            <ShieldAlert size={17} color="#e1b764" /> Retention &amp; Disposal Queue
          </h2>
          <div style={{ display: "grid", gap: 10 }}>
            {ops.ageing.slice(0, 4).map((a) => (
              <div key={a.id} style={{ padding: 12, borderRadius: 12, background: "var(--bg-deep)", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                <div>
                  <div style={{ fontSize: 13.5, fontWeight: 600 }}>{a.title}</div>
                  <div style={{ fontSize: 12, color: "#e1b764" }}>{a.ageDays} days in custody ({a.referenceCode})</div>
                </div>
                {hasPermission(userRole, "disposals:review") && (
                  <button type="button" className={styles.buttonQuiet} onClick={() => requestDisposal(a.id)}>Queue review</button>
                )}
              </div>
            ))}
            {ops.disposals.map((d) => (
              <div key={d.id} style={{ padding: 12, borderRadius: 12, background: "rgb(225 183 100 / 10%)", border: "1px solid rgb(225 183 100 / 26%)" }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
                  <strong>{d.itemTitle}</strong>
                  <span>{d.approvalCount}/2 approvals · {d.status}</span>
                </div>
                {hasPermission(userRole, "disposals:review") && d.status !== "completed" && d.status !== "rejected" && (
                  <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                    {userRole === "admin" && d.status === "requested" && <button type="button" className={styles.buttonQuiet} onClick={() => actDisposal(d.id, "approve")}>Approve</button>}
                    {userRole === "admin" && d.status === "approved" && <button type="button" className={styles.button} onClick={() => actDisposal(d.id, "complete")}><CheckCircle2 size={14} /> Complete disposal</button>}
                  </div>
                )}
              </div>
            ))}
          </div>
        </SpotlightCard>
      </div>

      {/* Handover Scheduling Modal */}
      <DialogModal open={Boolean(scheduleClaimId)} title="Schedule Supervised Campus Handover" onClose={() => setScheduleClaimId(null)}>
        <div style={{ display: "grid", gap: 14 }}>
          <label style={{ display: "grid", gap: 6, fontSize: 13 }}>
            Desk custody location
            <select value={scheduleLocation} onChange={(e) => setScheduleLocation(e.target.value)} style={{ minHeight: 40, borderRadius: 10, background: "var(--bg-deep)", border: "1px solid var(--border-subtle)", color: "var(--text-primary)", padding: "0 10px" }}>
              {CAMPUS_BUILDINGS.map((b) => <option key={b.name} value={b.name}>{b.name} — {b.deskName}</option>)}
            </select>
          </label>
          <label style={{ display: "grid", gap: 6, fontSize: 13 }}>
            Assigned verification officer
            <select value={scheduleOfficerId} onChange={(e) => setScheduleOfficerId(e.target.value)} style={{ minHeight: 40, borderRadius: 10, background: "var(--bg-deep)", border: "1px solid var(--border-subtle)", color: "var(--text-primary)", padding: "0 10px" }}>
              {ops.officers.map((o) => <option key={o.id} value={o.id}>{o.name} ({o.role})</option>)}
            </select>
          </label>
          <button type="button" className={styles.button} onClick={scheduleHandover}>Confirm schedule &amp; issue OTP</button>
        </div>
      </DialogModal>

      {/* Unmask Verifier Modal */}
      <DialogModal open={Boolean(unmaskedClaimId)} title="Verify Encrypted Ownership Proof" onClose={() => { setUnmaskedClaimId(null); setUnmaskedAnswers(null); }}>
        <div style={{ display: "grid", gap: 14 }}>
          {unmaskedAnswers ? (
            <div style={{ display: "grid", gap: 8 }}>
              <strong style={{ color: "#2dd4bf", fontSize: 13 }}>Audited unmasked answers:</strong>
              {unmaskedAnswers.map((ans, idx) => (
                <div key={idx} style={{ padding: 10, borderRadius: 10, background: "var(--bg-deep)", fontSize: 14 }}>{ans}</div>
              ))}
            </div>
          ) : (
            <>
              <p style={{ margin: 0, fontSize: 13.5, color: "var(--text-muted)" }}>
                Enter an explicit reason before decrypting claimant proof. This action writes directly to the campus audit ledger.
              </p>
              <input
                value={unmaskReason}
                onChange={(e) => setUnmaskReason(e.target.value)}
                placeholder="Reason (e.g., Reviewing CLM-2026 claim before approval)"
                style={{ minHeight: 40, padding: "0 12px", borderRadius: 10, background: "var(--bg-deep)", border: "1px solid var(--border-subtle)", color: "var(--text-primary)" }}
              />
              <button type="button" className={styles.button} onClick={revealClaimAnswers}>Reveal &amp; Log Audit Reason</button>
            </>
          )}
        </div>
      </DialogModal>
    </div>
  );
}
