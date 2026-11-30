"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Download, Lock, Mail, RefreshCw, ShieldCheck, UserPlus } from "lucide-react";
import { hasPermission } from "@/lib/campus/permissions";
import { userRoles, type UserRole } from "@/lib/campus/types";
import { useToast } from "@/components/ui/ToastProvider";
import { RoleBadge, SpotlightCard, StatusChip } from "@/components/ui/CampusUI";
import styles from "@/components/sites/campus-lost-found/Campus.module.css";

interface PersonRow {
  id: string; name: string; email: string; role: UserRole; department: string | null;
  disabled: boolean; twoFactorEnabled: boolean; activeSessions: number; consentVersion: string;
}

export function ManagePeopleTab({ userRole }: { userRole: UserRole }) {
  const { pushToast } = useToast();
  const [users, setUsers] = useState<PersonRow[]>([]);
  const [inviteName, setInviteName] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<UserRole>("staff");

  const loadPeople = useCallback(async () => {
    const res = await fetch("/api/manage/people", { cache: "no-store" });
    if (res.ok) {
      const data = (await res.json()) as { users: PersonRow[] };
      setUsers(data.users ?? []);
    }
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => { void loadPeople(); }, 0);
    return () => window.clearTimeout(t);
  }, [loadPeople]);

  async function invite(event: FormEvent) {
    event.preventDefault();
    const res = await fetch("/api/manage/people", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: inviteName, email: inviteEmail, role: inviteRole }),
    });
    const data = (await res.json()) as { error?: string; temporaryPassword?: string };
    if (!res.ok) {
      pushToast("Invite failed", data.error ?? "Permission denied.", "error");
      return;
    }
    setInviteName("");
    setInviteEmail("");
    pushToast("User invited", `Temporary password issued: ${data.temporaryPassword}`, "success");
    await loadPeople();
  }

  async function mutatePerson(userId: string, action: string, extra?: Record<string, unknown>) {
    const res = await fetch("/api/manage/people", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, action, ...extra }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) pushToast("Update blocked", data.error ?? "Forbidden.", "error");
    else pushToast("Account updated", "User access state updated cleanly.", "success");
    await loadPeople();
  }

  async function exportUserBundle(userId: string, email: string) {
    const res = await fetch(`/api/manage/people?userId=${encodeURIComponent(userId)}`, { cache: "no-store" });
    if (!res.ok) return;
    const blob = new Blob([await res.text()], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `dpdp-export-${email.split("@")[0]}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const canManage = hasPermission(userRole, "people:manage");

  return (
    <div style={{ display: "grid", gap: 22 }}>
      {canManage && (
        <SpotlightCard style={{ padding: 20 }}>
          <h2 style={{ margin: "0 0 12px", fontSize: 18, display: "flex", alignItems: "center", gap: 8 }}>
            <UserPlus size={17} color="#3ab3f8" /> Invite Campus Staff or Member
          </h2>
          <form onSubmit={invite} style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
            <input required value={inviteName} onChange={(e) => setInviteName(e.target.value)} placeholder="Full name" style={{ flex: "1 1 180px", minHeight: 40, padding: "0 12px", borderRadius: 10, background: "var(--bg-deep)", border: "1px solid var(--border-subtle)", color: "var(--text-primary)" }} />
            <input required type="email" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} placeholder="member@campus.edu" style={{ flex: "1 1 200px", minHeight: 40, padding: "0 12px", borderRadius: 10, background: "var(--bg-deep)", border: "1px solid var(--border-subtle)", color: "var(--text-primary)" }} />
            <select value={inviteRole} onChange={(e) => setInviteRole(e.target.value as UserRole)} style={{ minHeight: 40, padding: "0 12px", borderRadius: 10, background: "var(--bg-deep)", border: "1px solid var(--border-subtle)", color: "var(--text-primary)" }}>
              {userRoles.map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
            <button type="submit" className={styles.button}>Send Invite</button>
          </form>
        </SpotlightCard>
      )}

      <div className="campus-table-region" data-lenis-prevent>
        <table className="campus-table">
          <caption>Campus directory &amp; role access controls</caption>
          <thead>
            <tr>
              <th scope="col">Member</th>
              <th scope="col">Role</th>
              <th scope="col">2FA &amp; Sessions</th>
              <th scope="col">Status</th>
              <th scope="col">Controls</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <th scope="row">
                  <div>{u.name}</div>
                  <div style={{ fontSize: 12, color: "var(--text-muted)", fontWeight: 400 }}>{u.email}</div>
                </th>
                <td data-label="Role">
                  {canManage ? (
                    <select aria-label={`Role for ${u.email}`} value={u.role} onChange={(e) => mutatePerson(u.id, "set_role", { role: e.target.value })} style={{ minHeight: 34, padding: "0 8px", borderRadius: 8, background: "var(--bg-deep)", border: "1px solid var(--border-subtle)", color: "var(--text-primary)" }}>
                      {userRoles.map((r) => <option key={r} value={r}>{r}</option>)}
                    </select>
                  ) : <RoleBadge role={u.role} />}
                </td>
                <td data-label="Security">
                  <div style={{ fontSize: 12.5 }}>2FA: {u.twoFactorEnabled ? "On" : "Off"} · Sessions: {u.activeSessions}</div>
                </td>
                <td data-label="Status">
                  <StatusChip status={u.disabled ? "rejected" : "approved"} />
                </td>
                <td data-label="Controls">
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                    <button type="button" className={styles.buttonQuiet} onClick={() => exportUserBundle(u.id, u.email)}>
                      <Download size={13} /> Data JSON
                    </button>
                    {canManage && (
                      <>
                        <button type="button" className={styles.buttonQuiet} onClick={() => mutatePerson(u.id, "force_sign_out")}>Force sign-out</button>
                        <button type="button" className={styles.buttonQuiet} onClick={() => mutatePerson(u.id, "toggle_disable")}>{u.disabled ? "Activate" : "Deactivate"}</button>
                      </>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

interface PrivacyPayload {
  settings: { days: number; sessionTimeoutMinutes: number; weeklySummaryEnabled: boolean; weeklySummaryLastSentAt: string | null };
  expiredCandidates: number;
  consents: Array<{ id: string; email: string; noticeVersion: string; isMinor: boolean; guardianEmail: string | null; acceptedAt: string; withdrawnAt: string | null }>;
  deletions: Array<{ id: string; email: string; reason: string; scope: string; status: string; createdAt: string }>;
}

export function ManagePrivacyTab({ userRole }: { userRole: UserRole }) {
  const { pushToast } = useToast();
  const [data, setData] = useState<PrivacyPayload | null>(null);
  const [days, setDays] = useState(180);
  const [timeoutMin, setTimeoutMin] = useState(480);
  const [weeklyEnabled, setWeeklyEnabled] = useState(true);
  const [pending, setPending] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/manage/privacy", { cache: "no-store" });
    if (res.ok) {
      const json = (await res.json()) as PrivacyPayload;
      setData(json);
      setDays(json.settings.days);
      setTimeoutMin(json.settings.sessionTimeoutMinutes);
      setWeeklyEnabled(json.settings.weeklySummaryEnabled);
    }
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(t);
  }, [load]);

  async function runAction(action: string, payload: Record<string, unknown> = {}) {
    setPending(true);
    try {
      const res = await fetch("/api/manage/privacy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...payload }),
      });
      const out = (await res.json()) as { error?: string; expiredCount?: number; receipt?: { deliveredVia: string } };
      if (!res.ok) throw new Error(out.error ?? "Unable to update the policy.");
      if (action === "send_weekly_summary") {
        pushToast("Weekly summary published", out.receipt?.deliveredVia === "webhook" ? "Added to staff notifications and accepted by the email provider." : "Added to staff notifications.", "success");
      } else {
        pushToast("Privacy updated", action === "run_auto_expiry" ? `Marked ${out.expiredCount ?? 0} aged items expired.` : "Configuration updated.", "success");
      }
      await load();
    } catch (error) {
      pushToast("Privacy action failed", error instanceof Error ? error.message : "Unable to update the policy.", "error");
    } finally {
      setPending(false);
    }
  }

  if (!data) return <div className="campus-skeleton" style={{ height: 280 }} />;

  const canMutate = hasPermission(userRole, "privacy:manage");

  return (
    <div style={{ display: "grid", gap: 22 }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 18 }}>
        <SpotlightCard style={{ padding: 22, display: "grid", gap: 14 }}>
          <h2 style={{ margin: 0, fontSize: 18, display: "flex", alignItems: "center", gap: 8 }}>
            <Lock size={17} color="#f5c04a" /> Retention &amp; Session Timeout Policy
          </h2>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 190px), 1fr))", gap: 10 }}>
            <label style={{ display: "grid", gap: 4, fontSize: 12.5, color: "var(--text-muted)" }}>
              Retention days
              <input type="number" min={30} max={3650} value={days} onChange={(e) => setDays(Number(e.target.value))} disabled={!canMutate} style={{ minHeight: 38, padding: "0 10px", borderRadius: 8, background: "var(--bg-deep)", border: "1px solid var(--border-subtle)", color: "var(--text-primary)" }} />
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 12.5, color: "var(--text-muted)" }}>
              Session timeout (min)
              <input type="number" min={15} max={10080} value={timeoutMin} onChange={(e) => setTimeoutMin(Number(e.target.value))} disabled={!canMutate} style={{ minHeight: 38, padding: "0 10px", borderRadius: 8, background: "var(--bg-deep)", border: "1px solid var(--border-subtle)", color: "var(--text-primary)" }} />
            </label>
          </div>
          {canMutate && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
              <button type="button" className={styles.button} disabled={pending} onClick={() => runAction("update_settings", { days, sessionTimeoutMinutes: timeoutMin, weeklySummaryEnabled: weeklyEnabled })}>
                Save policy
              </button>
              <button type="button" className={styles.buttonSecondary} disabled={pending} onClick={() => runAction("run_auto_expiry")}>
                <RefreshCw size={14} /> Expire {data.expiredCandidates} aged items
              </button>
            </div>
          )}
        </SpotlightCard>

        <SpotlightCard style={{ padding: 22, display: "grid", gap: 12 }}>
          <h2 style={{ margin: 0, fontSize: 18, display: "flex", alignItems: "center", gap: 8 }}>
            <Mail size={17} color="#3ab3f8" /> Weekly Management Summary Digest
          </h2>
          <p style={{ margin: 0, fontSize: 13.5, color: "var(--text-muted)" }}>
            Last published <strong>{data.settings.weeklySummaryLastSentAt ? new Date(data.settings.weeklySummaryLastSentAt).toLocaleString() : "Never"}</strong>
          </p>
          {canMutate && (
            <label style={{ width: "fit-content" }}>
              <input type="checkbox" checked={weeklyEnabled} onChange={(event) => setWeeklyEnabled(event.target.checked)} /> Enable weekly summaries
            </label>
          )}
          {hasPermission(userRole, "reports:weekly") && (
            <button type="button" className={styles.buttonSecondary} style={{ width: "fit-content" }} disabled={pending || !data.settings.weeklySummaryEnabled} onClick={() => runAction("send_weekly_summary")}>
              Publish weekly summary
            </button>
          )}
        </SpotlightCard>
      </div>

      {/* Deletion & Anonymisation Queue */}
      <SpotlightCard style={{ padding: 22 }}>
        <h2 style={{ margin: "0 0 12px", fontSize: 18 }}>Deletion &amp; Anonymisation Queue ({data.deletions.length})</h2>
        <div style={{ display: "grid", gap: 10 }}>
          {data.deletions.map((d) => (
            <div key={d.id} style={{ padding: 12, borderRadius: 12, background: "var(--bg-deep)", display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 10, alignItems: "center" }}>
              <div>
                <div style={{ fontSize: 13.5, fontWeight: 620 }}>{d.email} ({d.scope})</div>
                <div style={{ fontSize: 12.5, color: "var(--text-muted)" }}>{d.reason}</div>
              </div>
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <StatusChip status={d.status} />
                {canMutate && d.status === "pending" && (
                  <>
                    <button type="button" className={styles.button} onClick={() => runAction("process_deletion", { requestId: d.id, decision: "complete" })}>Anonymise &amp; Complete</button>
                    <button type="button" className={styles.buttonQuiet} onClick={() => runAction("process_deletion", { requestId: d.id, decision: "reject" })}>Reject</button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      </SpotlightCard>

      {/* DPDP Consent Log */}
      <SpotlightCard style={{ padding: 22 }}>
        <h2 style={{ margin: "0 0 12px", fontSize: 18, display: "flex", alignItems: "center", gap: 8 }}>
          <ShieldCheck size={17} color="#2dd4bf" /> Immutable DPDP Consent Log
        </h2>
        <div className="campus-table-region" data-lenis-prevent>
          <table className="campus-table">
            <thead>
              <tr><th scope="col">Email</th><th scope="col">Version</th><th scope="col">Minor / Guardian</th><th scope="col">Accepted</th><th scope="col">Withdrawn</th></tr>
            </thead>
            <tbody>
              {data.consents.slice(0, 20).map((c) => (
                <tr key={c.id}>
                  <th scope="row">{c.email}</th>
                  <td data-label="Version">{c.noticeVersion}</td>
                  <td data-label="Guardian">{c.isMinor ? `Minor (${c.guardianEmail})` : "Adult"}</td>
                  <td data-label="Accepted">{new Date(c.acceptedAt).toLocaleDateString()}</td>
                  <td data-label="Withdrawn">{c.withdrawnAt ? new Date(c.withdrawnAt).toLocaleDateString() : "Active"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SpotlightCard>
    </div>
  );
}

interface AuditEntryRow {
  id: string; actorEmail: string; actorRole: string; action: string; targetType: string;
  targetId: string | null; reason: string | null; createdAt: string;
}

export function ManageAuditTab({ userRole }: { userRole: UserRole }) {
  const [entries, setEntries] = useState<AuditEntryRow[]>([]);
  const [q, setQ] = useState("");

  useEffect(() => {
    const params = q.trim() ? `?q=${encodeURIComponent(q.trim())}` : "";
    fetch(`/api/manage/audit${params}`, { cache: "no-store" })
      .then((res) => res.json() as Promise<{ entries?: AuditEntryRow[] }>)
      .then((res) => setEntries(res.entries ?? []))
      .catch(() => undefined);
  }, [q]);

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Filter audit trail by actor, action, reason..."
          style={{ flex: "1 1 260px", maxWidth: 420, minHeight: 40, padding: "0 12px", borderRadius: 10, background: "var(--surface-card)", border: "1px solid var(--border-subtle)", color: "var(--text-primary)" }}
        />
        {hasPermission(userRole, "audit:export") && (
          <div style={{ display: "flex", gap: 8 }}>
            <a className={styles.buttonSecondary} href="/api/manage/export?scope=audit&format=csv" download><Download size={14} /> Audit CSV</a>
            <a className={styles.buttonSecondary} href="/api/manage/export?scope=audit&format=pdf" download><Download size={14} /> Audit PDF</a>
          </div>
        )}
      </div>

      <div className="campus-table-region" data-lenis-prevent>
        <table className="campus-table">
          <caption>Audited views, unmasking reasons, and workflow mutations</caption>
          <thead>
            <tr><th scope="col">Timestamp</th><th scope="col">Actor</th><th scope="col">Action</th><th scope="col">Target</th><th scope="col">Reason</th></tr>
          </thead>
          <tbody>
            {entries.map((e) => (
              <tr key={e.id}>
                <th scope="row" style={{ fontSize: 12 }}>{new Date(e.createdAt).toLocaleString()}</th>
                <td data-label="Actor">{e.actorEmail} ({e.actorRole})</td>
                <td data-label="Action" style={{ color: "#bee6fc", fontWeight: 620 }}>{e.action}</td>
                <td data-label="Target">{e.targetType} {e.targetId ? `· ${e.targetId.slice(-6)}` : ""}</td>
                <td data-label="Reason" style={{ color: "var(--text-muted)" }}>{e.reason ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
