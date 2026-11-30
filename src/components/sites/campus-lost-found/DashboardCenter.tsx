"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowRight, Bell, CheckCircle2, KeyRound, LockKeyhole, MapPin, ShieldAlert, ShieldCheck, Trash2 } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { CAMPUS_BUILDINGS } from "@/lib/campus/buildings";
import type { ClaimStatus, MatchView, PublicItem, SafeUser } from "@/lib/campus/types";
import { useToast } from "@/components/ui/ToastProvider";
import { ConfettiBurst } from "@/components/ui/ConfettiBurst";
import { BentoGrid, BentoTile, ScoreRing } from "@/components/ui/BentoSystem";
import { CategoryBadge, DialogModal, EmptyState, PageHeader, RoleBadge, StatusChip, WorkflowStepper } from "@/components/ui/CampusUI";
import styles from "@/components/sites/campus-lost-found/Campus.module.css";

interface ClaimView {
  id: string;
  referenceCode: string;
  status: ClaimStatus;
  reviewNote: string | null;
  createdAt: string;
  item: { id: string; referenceCode: string; title: string; category: string; location: string } | null;
  handover: { id: string; scheduledAt: string; custodyLocation: string; acknowledged: boolean; qrToken: string } | null;
}

interface NotificationView { id: string; kind: string; message: string; href: string | null; readAt: string | null; createdAt: string }
interface AlertView { id: string; query: string; kind: string; category: string; building: string; active: boolean; createdAt: string }
interface PrivacySnapshot {
  privacy: { twoFactorEnabled: boolean; isMinor: boolean; guardianEmail: string | null; consentVersion: string; consentAcceptedAt: string | null };
  consents: Array<{ id: string; noticeVersion: string; purposes: string[]; acceptedAt: string; withdrawnAt: string | null }>;
  deletions: Array<{ id: string; reason: string; scope: string; status: string; createdAt: string }>;
}

const CLAIM_STAGES = ["Submitted", "Reviewing", "Matched", "Approved", "Pickup Ready", "Collected"] as const;

function claimStageIndex(status: ClaimStatus): number {
  switch (status) {
    case "submitted": return 0;
    case "under_review":
    case "verification_required": return 1;
    case "approved": return 3;
    case "handover_scheduled": return 4;
    case "completed": return 5;
    default: return 0;
  }
}

async function dashboardRequest<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, { cache: "no-store", ...options });
  const data = (await response.json()) as T & { error?: string };
  if (!response.ok) throw new Error(data.error ?? "Could not complete the request. Try again.");
  return data;
}

export default function DashboardCenter() {
  const { pushToast } = useToast();
  const [user, setUser] = useState<SafeUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);
  const [claims, setClaims] = useState<ClaimView[]>([]);
  const [reports, setReports] = useState<PublicItem[]>([]);
  const [notifications, setNotifications] = useState<NotificationView[]>([]);
  const [alerts, setAlerts] = useState<AlertView[]>([]);
  const [mutedAlerts, setMutedAlerts] = useState<Set<string>>(() => new Set());
  const [matches, setMatches] = useState<MatchView[]>([]);
  const [privacyData, setPrivacyData] = useState<PrivacySnapshot | null>(null);
  const [codes, setCodes] = useState<Record<string, { code: string; qrToken: string; custodyLocation: string }>>({});
  const [notifOpen, setNotifOpen] = useState(false);
  const [totpSetup, setTotpSetup] = useState<{ secret: string; otpauthUrl: string } | null>(null);
  const [totpCode, setTotpCode] = useState("");
  const [deletionReason, setDeletionReason] = useState("");
  const [celebrate, setCelebrate] = useState(false);

  const refreshAll = useCallback(async (signal?: AbortSignal) => {
    setLoadError("");
    try {
      const options = { signal };
      const { user } = await dashboardRequest<{ user: SafeUser | null }>("/api/auth/me", options);
      if (signal?.aborted) return;
      setUser(user);
      if (!user) return;

      const [claimsRes, itemsRes, notifsRes, alertsRes, matchesRes, privRes] = await Promise.all([
        dashboardRequest<{ claims: ClaimView[] }>("/api/claims", options),
        dashboardRequest<{ items: PublicItem[] }>("/api/my/items", options),
        dashboardRequest<{ notifications: NotificationView[] }>("/api/notifications", options),
        dashboardRequest<{ alerts: AlertView[] }>("/api/alerts", options),
        dashboardRequest<{ matches: MatchView[] }>("/api/matches", options),
        dashboardRequest<PrivacySnapshot>("/api/my/privacy", options),
      ]);
      if (signal?.aborted) return;
      setClaims(claimsRes.claims);
      setReports(itemsRes.items);
      setNotifications(notifsRes.notifications);
      setAlerts(alertsRes.alerts);
      setMatches(matchesRes.matches);
      setPrivacyData(privRes);
      if (claimsRes.claims.some((claim) => claim.status === "completed")) setCelebrate(true);
    } catch (error) {
      if (!signal?.aborted) setLoadError(error instanceof Error ? error.message : "Could not load your dashboard.");
    } finally {
      if (!signal?.aborted) setAuthChecked(true);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => { void refreshAll(controller.signal); }, 0);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [refreshAll]);

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setSavingProfile(true);
    try {
      const { user } = await dashboardRequest<{ user: SafeUser }>("/api/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: fields.get("name"), department: fields.get("department") }),
      });
      setUser(user);
      pushToast("Profile saved", "Your campus profile has been updated.", "success");
    } catch (error) {
      pushToast("Profile update failed", error instanceof Error ? error.message : "Try again.", "error");
    } finally {
      setSavingProfile(false);
    }
  }

  async function acknowledgeHandover(claimId: string) {
    const res = await fetch(`/api/claims/${claimId}/handover/acknowledge`, { method: "POST" });
    if (!res.ok) {
      const err = (await res.json()) as { error?: string };
      pushToast("Could not acknowledge", err.error ?? "Error acknowledging handover.", "error");
      return;
    }
    await unlockCode(claimId);
    await refreshAll();
  }

  async function unlockCode(claimId: string) {
    const res = await fetch(`/api/claims/${claimId}/handover`, { cache: "no-store" });
    const data = (await res.json()) as { handover?: { code: string; qrToken: string; custodyLocation: string }; error?: string };
    if (!res.ok || !data.handover) {
      pushToast("Code unavailable", data.error ?? "Confirm handover schedule first.", "error");
      return;
    }
    setCodes((prev) => ({ ...prev, [claimId]: data.handover! }));
    pushToast("Pickup pass unlocked", "Present this 6-digit code at the campus desk.", "success");
  }

  async function submitExtraVerification(claimId: string, event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const answers = String(form.get("extraAnswers") ?? "").split("\n").map((s) => s.trim()).filter(Boolean);
    const res = await fetch(`/api/claims/${claimId}/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ answers }),
    });
    if (!res.ok) {
      pushToast("Error", "Could not submit extra verification details.", "error");
      return;
    }
    pushToast("Verification updated", "Your extra clues were sent securely to campus verifiers.", "success");
    await refreshAll();
  }

  async function deleteAlert(id: string) {
    try {
      await dashboardRequest(`/api/alerts?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      setAlerts((prev) => prev.filter((a) => a.id !== id));
      pushToast("Alert removed", "Saved search alert deleted.", "info");
    } catch (error) {
      pushToast("Could not remove alert", error instanceof Error ? error.message : "Try again.", "error");
    }
  }

  async function markNotifRead(id: string) {
    try {
      await dashboardRequest("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, readAt: new Date().toISOString() } : n)));
    } catch (error) {
      pushToast("Could not mark notification read", error instanceof Error ? error.message : "Try again.", "error");
    }
  }

  async function handlePrivacyAction(action: string, extra?: Record<string, unknown>) {
    const res = await fetch("/api/my/privacy", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, ...extra }),
    });
    const data = (await res.json()) as { secret?: string; otpauthUrl?: string; error?: string };
    if (!res.ok) {
      pushToast("Action failed", data.error ?? "Could not update setting.", "error");
      return;
    }
    if (action === "setup_2fa" && data.secret) {
      setTotpSetup({ secret: data.secret, otpauthUrl: data.otpauthUrl ?? "" });
    } else if (action === "confirm_2fa") {
      setTotpSetup(null);
      setTotpCode("");
      pushToast("2FA Enabled", "Two-factor authenticator verification is now active.", "success");
    } else if (action === "disable_2fa") {
      pushToast("2FA Disabled", "Please sign in again cleanly.", "info");
    } else if (action === "withdraw_consent") {
      pushToast("Consent withdrawn", "Anonymisation request created under DPDP policy.", "info");
    } else {
      setDeletionReason("");
      pushToast("Privacy request queued", "Campus administrators will review your data request.", "success");
    }
    await refreshAll();
  }

  if (!authChecked) {
    return (
      <div className={styles.pageSurface}>
        <div className={styles.contentShell}>
          <div className="campus-skeleton" style={{ height: 300 }} />
        </div>
      </div>
    );
  }

  if (loadError || !user) {
    return (
      <div className={styles.pageSurface}>
        <div className={styles.contentShell}>
          <PageHeader
            breadcrumbs={[{ label: "Home", href: "/" }, { label: "My Dashboard" }]}
            eyebrow="Personal Workspace"
            title="Your claims, pickup passes, and alerts."
            subtitle="Sign in with your campus account to view live claim steppers, reveal 6-digit handover QR codes, and manage search alerts."
          />
          {loadError ? (
            <EmptyState title="Dashboard unavailable" description={loadError} actionLabel="Try again" onAction={() => { void refreshAll(); }} />
          ) : (
            <BentoGrid>
              <BentoTile span={6} tone="gold" eyebrow="Student sign in" title="Unlock your claims workspace">
                <p style={{ margin: 0, fontSize: 14, lineHeight: 1.55 }}>
                  Review active ownership verification progress, open pickup QR codes, and manage DPDP consent records.
                </p>
                <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: "auto" }}>
                  <Link href="/sign-in?next=%2Fdashboard" className={styles.button}>
                    Sign in to dashboard <ArrowRight size={14} />
                  </Link>
                  <Link href="/browse" className={styles.buttonSecondary}>
                    Explore 40+ items
                  </Link>
                </div>
              </BentoTile>
              <BentoTile span={6} tone="cobalt" eyebrow="Quick track" title="Track with an LF code instead">
                <p style={{ margin: 0, fontSize: 14, color: "var(--text-muted)", lineHeight: 1.55 }}>
                  Have an LF-2026 reference code? Check custody status and follow notifications without signing in.
                </p>
                <Link href="/track" className={styles.buttonSecondary} style={{ width: "fit-content", marginTop: "auto" }}>
                  Open reference tracker <ArrowRight size={14} />
                </Link>
              </BentoTile>
            </BentoGrid>
          )}
        </div>
      </div>
    );
  }

  const unreadCount = notifications.filter((n) => !n.readAt).length;
  const activeClaimLocations = new Set([
    ...reports.map((r) => r.building),
    ...claims.map((c) => c.item?.location).filter(Boolean),
    ...matches.map((m) => m.item.building),
  ]);

  return (
    <div className={styles.pageSurface}>
      <ConfettiBurst active={celebrate} />
      <div className={styles.contentShell}>
        <PageHeader
          breadcrumbs={[{ label: "Home", href: "/" }, { label: "My Dashboard" }]}
          eyebrow={<>Personal Workspace · <RoleBadge role={user.role} /></>}
          title={`Welcome back, ${user.name.split(" ")[0]}.`}
          subtitle="Track active verification claims, reveal pickup QR codes, compare suggested matches, and configure saved alerts."
          actions={
            <>
              <button type="button" className={styles.buttonSecondary} onClick={() => setNotifOpen(true)}>
                <Bell size={15} aria-hidden="true" /> Notifications {unreadCount > 0 ? `(${unreadCount})` : ""}
              </button>
              <a className={styles.buttonSecondary} href="#profile">Profile</a>
              <Link className={styles.button} href="/report/lost">
                New lost report <ArrowRight size={14} />
              </Link>
            </>
          }
        />

        <BentoGrid>
          {/* 1. Active Claim (Animated 6-step tracker + Pickup QR) */}
          <BentoTile
            span={8}
            tone="cobalt"
            expandable={claims.length > 6}
            viewTransitionName="tile-active-claim"
            eyebrow="Active claim"
            title={`My Ownership Claims (${claims.length})`}
            subtitle="Animated 6-step verification progress and supervised 6-digit pickup QR passes."
            expandedContent={
              claims.length > 6 ? (
                <div style={{ display: "grid", gap: 14 }}>
                  {claims.slice(6).map((claim) => (
                    <div key={claim.id} style={{ padding: 14, borderRadius: 18, background: "rgb(6 18 46 / 75%)", border: "1px solid var(--border-subtle)", display: "grid", gap: 10 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                        <strong>{claim.referenceCode} · {claim.item?.title ?? "Campus Item"}</strong>
                        <StatusChip status={claim.status} />
                      </div>
                      <WorkflowStepper steps={CLAIM_STAGES} currentIndex={claimStageIndex(claim.status)} />
                    </div>
                  ))}
                </div>
              ) : undefined
            }
          >
            {claims.length ? (
              <div style={{ display: "grid", gap: 16 }}>
                {claims.slice(0, 6).map((claim) => {
                  const pass = codes[claim.id];
                  return (
                    <div
                      key={claim.id}
                      style={{
                        padding: 16,
                        borderRadius: 20,
                        background: "rgb(6 18 46 / 78%)",
                        border: "1px solid rgb(58 179 248 / 26%)",
                        display: "grid",
                        gap: 14,
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
                        <div style={{ minWidth: 0 }}>
                          <span style={{ fontSize: 12, fontWeight: 720, color: "#ffe08a" }}>{claim.referenceCode}</span>
                          <h3 style={{ margin: "2px 0 0", fontSize: 18, fontWeight: 670, overflowWrap: "anywhere" }}>
                            {claim.item?.title ?? "Campus Item"}{" "}
                            {claim.item && <span style={{ fontSize: 12.5, color: "var(--text-muted)", fontWeight: 400 }}>({claim.item.referenceCode})</span>}
                          </h3>
                        </div>
                        <StatusChip status={claim.status} />
                      </div>

                      <WorkflowStepper steps={CLAIM_STAGES} currentIndex={claimStageIndex(claim.status)} />

                      {claim.reviewNote && (
                        <p style={{ margin: 0, fontSize: 13, color: "var(--text-muted)" }}>
                          Reviewer note: <strong style={{ color: "var(--text-primary)" }}>{claim.reviewNote}</strong>
                        </p>
                      )}

                      {claim.status === "verification_required" && (
                        <form onSubmit={(e) => submitExtraVerification(claim.id, e)} style={{ display: "grid", gap: 8, padding: 14, borderRadius: 12, background: "var(--bg-deep)" }}>
                          <label style={{ fontSize: 13, fontWeight: 600 }}>
                            Provide additional verification details requested by verifier:
                            <textarea name="extraAnswers" required rows={2} style={{ width: "100%", marginTop: 6, padding: 10, borderRadius: 10, background: "var(--surface-card)", border: "1px solid var(--border-subtle)", color: "var(--text-primary)" }} />
                          </label>
                          <button type="submit" className={styles.buttonSecondary} style={{ width: "fit-content" }}>Send encrypted proof</button>
                        </form>
                      )}

                      {claim.handover && (
                        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 12, padding: 14, borderRadius: 16, background: "rgb(45 212 191 / 12%)", border: "1px solid rgb(45 212 191 / 34%)" }}>
                          <div>
                            <div style={{ fontSize: 13.5, fontWeight: 680, color: "#5eead4" }}>
                              Supervised Pickup at {claim.handover.custodyLocation}
                            </div>
                            <div style={{ fontSize: 12.5, color: "var(--text-muted)" }}>
                              Scheduled {new Date(claim.handover.scheduledAt).toLocaleString()} · Token {claim.handover.qrToken}
                            </div>
                          </div>
                          {pass ? (
                            <div style={{ padding: "8px 16px", borderRadius: 14, background: "#06122e", border: "1px solid #f5c04a", textAlign: "center" }}>
                              <div style={{ fontSize: 10.5, color: "#ffe08a", textTransform: "uppercase", fontWeight: 700 }}>6-Digit Pickup PIN</div>
                              <strong style={{ fontSize: 22, letterSpacing: "0.18em", color: "#5eead4" }}>{pass.code}</strong>
                              <QRCodeSVG value={pass.code} size={92} marginSize={4} title="Pickup PIN QR code" style={{ display: "block", margin: "6px auto 0", borderRadius: 4 }} />
                            </div>
                          ) : claim.handover.acknowledged ? (
                            <button type="button" className={styles.button} onClick={() => unlockCode(claim.id)}>
                              <KeyRound size={15} /> Reveal 6-digit code
                            </button>
                          ) : (
                            <button type="button" className={styles.button} onClick={() => acknowledgeHandover(claim.id)}>
                              <CheckCircle2 size={15} /> Confirm attendance &amp; reveal code
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <EmptyState title="No active ownership claims" description="Browse found items on campus to submit a claim with your private details." actionLabel="Browse campus board" actionHref="/browse" />
            )}
          </BentoTile>

          {/* 2. Alerts (Toggle switches) */}
          <BentoTile span={4} tone="gold" eyebrow="Alerts" title={`Saved Watches (${alerts.length})`}>
            {alerts.length ? (
              <div style={{ display: "grid", gap: 10 }}>
                {alerts.map((a) => {
                  const paused = mutedAlerts.has(a.id);
                  return (
                    <div key={a.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, padding: 12, borderRadius: 16, background: "rgb(26 18 4 / 10%)", border: "1px solid rgb(26 18 4 / 16%)" }}>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 13.5, fontWeight: 720, color: "#1a1204" }}>{a.query || a.category || a.building || "All Campus Items"}</div>
                        <div style={{ fontSize: 12, color: "#4a3509" }}>{[a.kind || "any", a.category || "any category", a.building || "any building"].join(" · ")}</div>
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={!paused}
                          onClick={() => setMutedAlerts((prev) => {
                            const next = new Set(prev);
                            if (next.has(a.id)) next.delete(a.id);
                            else next.add(a.id);
                            return next;
                          })}
                          style={{
                            padding: "5px 10px",
                            borderRadius: 999,
                            border: 0,
                            background: paused ? "rgb(26 18 4 / 14%)" : "#06122e",
                            color: paused ? "#4a3509" : "#ffe08a",
                            fontSize: 11.5,
                            fontWeight: 700,
                            cursor: "pointer",
                          }}
                        >
                          {paused ? "Paused" : "On"}
                        </button>
                        <button type="button" aria-label="Delete alert" onClick={() => deleteAlert(a.id)} style={{ background: "transparent", border: 0, color: "#991b1b", cursor: "pointer" }}>
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p style={{ margin: 0, fontSize: 13.5 }}>Save searches on the Browse page to watch new matching intakes.</p>
            )}
            <Link href="/browse" className={styles.buttonSecondary} style={{ width: "fit-content", marginTop: "auto", background: "#06122e", color: "#ffe08a" }}>
              Add alert on Browse <ArrowRight size={14} />
            </Link>
          </BentoTile>

          {/* 3. Matches for you (Score rings) */}
          <BentoTile span={6} tone="raised" eyebrow="Matches for you" title={`Smart Clue Overlaps (${matches.length})`} expandable={matches.length > 2}>
            {matches.length ? (
              <div style={{ display: "grid", gap: 12 }}>
                {matches.slice(0, 3).map((m) => (
                  <Link
                    key={m.id}
                    href={`/items/${m.item.id}`}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 14,
                      padding: 14,
                      borderRadius: 18,
                      background: "rgb(6 18 46 / 82%)",
                      border: "1px solid rgb(58 179 248 / 22%)",
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 4 }}>
                        <span style={{ fontSize: 11.5, fontWeight: 720, color: "#ffe08a" }}>{m.item.referenceCode}</span>
                        <CategoryBadge category={m.item.category} />
                      </div>
                      <strong style={{ display: "block", fontSize: 15, color: "var(--text-primary)" }}>{m.item.title}</strong>
                      <span style={{ fontSize: 12.5, color: "var(--text-muted)" }}>{m.item.building} · {m.reasons.slice(0, 2).join(" · ")}</span>
                    </div>
                    <ScoreRing score={m.score} size={58} strokeWidth={6} />
                  </Link>
                ))}
              </div>
            ) : (
              <p style={{ margin: 0, fontSize: 13.5, color: "var(--text-muted)" }}>New match suggestions appear automatically as items arrive across campus buildings.</p>
            )}
          </BentoTile>

          {/* 4. My reports (Mini cards + expandable table) */}
          <BentoTile
            span={6}
            tone="navy"
            expandable={reports.length > 0}
            eyebrow="My reports"
            title={`My Submitted Reports (${reports.length})`}
            expandedContent={
              reports.length ? (
                <div className="campus-table-region">
                  <table className="campus-table">
                    <caption>Your submitted lost and found reports</caption>
                    <thead>
                      <tr>
                        <th scope="col">Reference</th>
                        <th scope="col">Title</th>
                        <th scope="col">Category</th>
                        <th scope="col">Status</th>
                        <th scope="col">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {reports.map((r) => (
                        <tr key={r.id}>
                          <th scope="row">{r.referenceCode}</th>
                          <td data-label="Title">{r.title}</td>
                          <td data-label="Category"><CategoryBadge category={r.category} /></td>
                          <td data-label="Status"><StatusChip status={r.status} /></td>
                          <td data-label="Action"><Link href={`/items/${r.id}`} style={{ color: "#ffe08a", fontWeight: 650 }}>Open</Link></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : undefined
            }
          >
            {reports.length ? (
              <div style={{ display: "grid", gap: 10 }}>
                {reports.slice(0, 3).map((r) => (
                  <Link
                    key={r.id}
                    href={`/items/${r.id}`}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 12,
                      padding: 10,
                      borderRadius: 16,
                      background: "rgb(15 45 107 / 66%)",
                      border: "1px solid var(--border-subtle)",
                    }}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={r.imageUrl || r.illustrationUrl} alt={r.title} width={54} height={42} style={{ borderRadius: 10, objectFit: "cover" }} />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontSize: 13.5, fontWeight: 660, color: "var(--text-primary)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{r.title}</div>
                      <div style={{ fontSize: 12, color: "var(--text-muted)" }}>{r.referenceCode} · {r.building}</div>
                    </div>
                    <StatusChip status={r.status} />
                  </Link>
                ))}
              </div>
            ) : (
              <EmptyState title="No items submitted yet" description="Report a lost or found item anytime to generate a trackable LF reference code." actionLabel="Report lost" actionHref="/report/lost" />
            )}
          </BentoTile>

          {/* 5. Campus map mini map with user's active pins */}
          <BentoTile span={6} tone="raised" eyebrow="Campus map" title="Buildings linked to your items">
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(145px, 1fr))", gap: 8 }}>
              {CAMPUS_BUILDINGS.map((b) => {
                const pinned = activeClaimLocations.has(b.name);
                return (
                  <Link
                    key={b.name}
                    href={`/browse?location=${encodeURIComponent(b.name)}`}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      padding: "9px 11px",
                      borderRadius: 14,
                      background: pinned ? "rgb(245 192 74 / 16%)" : "rgb(6 18 46 / 74%)",
                      border: pinned ? "1px solid rgb(245 192 74 / 52%)" : "1px solid var(--border-subtle)",
                      color: pinned ? "#ffe08a" : "var(--text-muted)",
                      fontSize: 12.5,
                      fontWeight: pinned ? 700 : 520,
                    }}
                  >
                    <MapPin size={14} aria-hidden="true" color={pinned ? "#f5c04a" : "#3ab3f8"} />
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{b.name}</span>
                  </Link>
                );
              })}
            </div>
            <Link href="/map" className={styles.buttonQuiet} style={{ width: "fit-content" }}>
              Open full campus hotspot map <ArrowRight size={14} />
            </Link>
          </BentoTile>

          {/* 6. Timeline (Activity feed) */}
          <BentoTile span={6} tone="navy" eyebrow="Timeline" title="Recent Activity Feed">
            <div style={{ display: "grid", gap: 10 }}>
              {notifications.length ? notifications.slice(0, 4).map((n) => (
                <div key={n.id} style={{ padding: 12, borderRadius: 16, background: n.readAt ? "rgb(6 18 46 / 65%)" : "rgb(58 179 248 / 12%)", border: "1px solid var(--border-subtle)" }}>
                  <div style={{ fontSize: 13.5, color: "var(--text-primary)" }}>{n.message}</div>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5, color: "var(--text-muted)", marginTop: 6 }}>
                    <span>{new Date(n.createdAt).toLocaleString()}</span>
                    {!n.readAt && (
                      <button type="button" onClick={() => markNotifRead(n.id)} style={{ background: "transparent", border: 0, color: "#ffe08a", fontWeight: 650, cursor: "pointer" }}>
                        Mark read
                      </button>
                    )}
                  </div>
                </div>
              )) : (
                <p style={{ margin: 0, fontSize: 13.5, color: "var(--text-muted)" }}>Claim updates and custody events appear here automatically.</p>
              )}
            </div>
          </BentoTile>

          {/* 7. Profile Bento Tile */}
          <BentoTile span={6} tone="raised" eyebrow="Account" title="Campus profile">
            <form id="profile" className={styles.profileFields} key={`${user.name}\n${user.department ?? ""}`} onSubmit={saveProfile}>
              <label>
                Name
                <input name="name" defaultValue={user.name} autoComplete="name" minLength={2} maxLength={80} required />
              </label>
              <label>
                Department (optional)
                <input name="department" defaultValue={user.department ?? ""} maxLength={80} />
              </label>
              <label>
                Campus email
                <input type="email" value={user.email} readOnly />
              </label>
              <button type="submit" className={styles.buttonSecondary} disabled={savingProfile}>
                {savingProfile ? "Saving…" : "Save profile"}
              </button>
            </form>
          </BentoTile>

          {/* 8. Privacy, 2FA & DPDP Rights Bento Tile */}
          <BentoTile span={6} tone="cobalt" eyebrow="DPDP & Security" title={<span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}><ShieldCheck size={18} color="#ffe08a" /> Privacy, 2FA &amp; Rights</span>}>
            {privacyData && (
              <>
                <div style={{ padding: 12, borderRadius: 14, background: "rgb(6 18 46 / 75%)", fontSize: 13 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span>Two-factor authentication (TOTP)</span>
                    <strong style={{ color: privacyData.privacy.twoFactorEnabled ? "#5eead4" : "var(--text-muted)" }}>
                      {privacyData.privacy.twoFactorEnabled ? "Enabled" : "Off"}
                    </strong>
                  </div>
                  {!privacyData.privacy.twoFactorEnabled && !totpSetup && (
                    <button type="button" className={styles.buttonSecondary} style={{ marginTop: 10 }} onClick={() => handlePrivacyAction("setup_2fa")}>
                      <LockKeyhole size={14} /> Enable 2FA authenticator
                    </button>
                  )}
                  {totpSetup && (
                    <div style={{ marginTop: 10, display: "grid", gap: 8 }}>
                      <div style={{ fontSize: 12, color: "#ffe08a" }}>Secret key: <code>{totpSetup.secret}</code></div>
                      <div style={{ display: "flex", gap: 8 }}>
                        <input value={totpCode} onChange={(e) => setTotpCode(e.target.value)} placeholder="6-digit code" style={{ minHeight: 36, padding: "0 10px", borderRadius: 8, background: "var(--surface-card)", border: "1px solid var(--border-subtle)", color: "var(--text-primary)" }} />
                        <button type="button" className={styles.button} onClick={() => handlePrivacyAction("confirm_2fa", { code: totpCode })}>Verify</button>
                      </div>
                    </div>
                  )}
                  {privacyData.privacy.twoFactorEnabled && (
                    <button type="button" className={styles.buttonQuiet} style={{ marginTop: 8 }} onClick={() => handlePrivacyAction("disable_2fa")}>Disable 2FA</button>
                  )}
                </div>

                <div style={{ display: "grid", gap: 8 }}>
                  <div style={{ fontSize: 12.5, color: "var(--text-muted)" }}>
                    DPDP Notice accepted: <strong>{privacyData.privacy.consentVersion}</strong>
                  </div>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <input value={deletionReason} onChange={(e) => setDeletionReason(e.target.value)} placeholder="Reason for anonymisation/deletion..." style={{ flex: "1 1 180px", minHeight: 38, padding: "0 10px", borderRadius: 10, background: "var(--bg-deep)", border: "1px solid var(--border-subtle)", color: "var(--text-primary)", fontSize: 13 }} />
                    <button type="button" className={styles.buttonSecondary} onClick={() => handlePrivacyAction("request_deletion", { reason: deletionReason || "Request account anonymisation.", scope: "anonymize" })}>
                      <ShieldAlert size={14} /> Request deletion
                    </button>
                    <button type="button" className={styles.buttonQuiet} onClick={() => handlePrivacyAction("withdraw_consent")}>
                      Withdraw consent
                    </button>
                  </div>
                </div>
              </>
            )}
          </BentoTile>
        </BentoGrid>

        <DialogModal open={notifOpen} title="Notifications Inbox" onClose={() => setNotifOpen(false)}>
          <div style={{ display: "grid", gap: 10 }}>
            {notifications.length ? (
              notifications.map((n) => (
                <div key={n.id} style={{ padding: 12, borderRadius: 12, background: n.readAt ? "var(--bg-deep)" : "rgb(58 179 248 / 12%)", border: "1px solid var(--border-subtle)", display: "grid", gap: 6 }}>
                  <div style={{ fontSize: 13.5, color: "var(--text-primary)" }}>{n.message}</div>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "var(--text-muted)" }}>
                    <span>{new Date(n.createdAt).toLocaleString()}</span>
                    <div style={{ display: "flex", gap: 10 }}>
                      {n.href && <Link href={n.href} onClick={() => setNotifOpen(false)} style={{ color: "#3ab3f8" }}>Open</Link>}
                      {!n.readAt && (
                        <button type="button" onClick={() => markNotifRead(n.id)} style={{ background: "transparent", border: 0, color: "#5eead4", cursor: "pointer" }}>Mark read</button>
                      )}
                    </div>
                  </div>
                </div>
              ))
            ) : (
              <p style={{ margin: 0, color: "var(--text-muted)" }}>You have no notifications yet.</p>
            )}
          </div>
        </DialogModal>
      </div>
    </div>
  );
}
