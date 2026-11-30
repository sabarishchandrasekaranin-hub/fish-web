"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { Activity, AlertTriangle, BarChart3, Inbox, Lock, PackageCheck, ShieldCheck, Users } from "lucide-react";
import { canAccessConsole, hasPermission } from "@/lib/campus/permissions";
import type { SafeUser } from "@/lib/campus/types";
import { CountUpNumber, EmptyState, PageHeader, RoleBadge, SpotlightCard } from "@/components/ui/CampusUI";
import styles from "@/components/sites/campus-lost-found/Campus.module.css";

const TabSkeleton = () => <div className="campus-skeleton" style={{ height: 320 }} />;

const ManageSubmissionsTab = dynamic(
  () => import("@/components/sites/campus-lost-found/ManageSubmissionsTab").then((m) => m.ManageSubmissionsTab),
  { ssr: false, loading: TabSkeleton },
);
const ManageOperationsTab = dynamic(
  () => import("@/components/sites/campus-lost-found/ManageOperationsTab").then((m) => m.ManageOperationsTab),
  { ssr: false, loading: TabSkeleton },
);
const ManagePeopleTab = dynamic(
  () => import("@/components/sites/campus-lost-found/ManageGovernanceTabs").then((m) => m.ManagePeopleTab),
  { ssr: false, loading: TabSkeleton },
);
const ManagePrivacyTab = dynamic(
  () => import("@/components/sites/campus-lost-found/ManageGovernanceTabs").then((m) => m.ManagePrivacyTab),
  { ssr: false, loading: TabSkeleton },
);
const ManageAuditTab = dynamic(
  () => import("@/components/sites/campus-lost-found/ManageGovernanceTabs").then((m) => m.ManageAuditTab),
  { ssr: false, loading: TabSkeleton },
);

interface OverviewResponse {
  kpis: {
    totalReported: number; openFound: number; openLost: number; returnedCount: number;
    returnRate: number; avgHoursToReturn: number; pendingClaims: number; completedHandovers: number; openHelp: number;
  };
  sparklines: Array<{ day: string; reported: number; returned: number }>;
  alerts: {
    claimsOver24h: Array<{ id: string; referenceCode: string; ageHours: number; status: string }>;
    nearExpiry: Array<{ id: string; referenceCode: string; title: string; building: string; ageDays: number }>;
    unmatchedOver7d: Array<{ id: string; referenceCode: string; title: string; kind: string; ageDays: number }>;
  };
  charts: {
    byCategory: Array<{ category: string; count: number }>;
    byBuilding: Array<{ building: string; count: number }>;
    staffWorkload: Array<{ staffName: string; count: number }>;
  };
  activityFeed: Array<{ id: string; actorEmail: string; actorRole: string; action: string; targetType: string; reason: string | null; createdAt: string }>;
}

type ConsoleTab = "overview" | "submissions" | "operations" | "people" | "privacy" | "audit";

export default function ManageConsole() {
  const [user, setUser] = useState<SafeUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [tab, setTab] = useState<ConsoleTab>("overview");
  const [overview, setOverview] = useState<OverviewResponse | null>(null);

  useEffect(() => {
    fetch("/api/auth/me", { cache: "no-store" })
      .then((res) => res.json() as Promise<{ user: SafeUser | null }>)
      .then(async (auth) => {
        setUser(auth.user);
        if (auth.user && canAccessConsole(auth.user.role)) {
          const ov = await fetch("/api/manage/overview", { cache: "no-store" });
          if (ov.ok) setOverview((await ov.json()) as OverviewResponse);
        }
      })
      .finally(() => setAuthChecked(true));
  }, []);

  if (!authChecked) {
    return (
      <div className={styles.pageSurface}>
        <div className={styles.contentShell}>
          <div className="campus-skeleton" style={{ height: 300 }} />
        </div>
      </div>
    );
  }

  if (!user || !canAccessConsole(user.role)) {
    return (
      <div className={styles.pageSurface}>
        <div className={styles.contentShell}>
          <EmptyState
            title="Restricted Management Console"
            description="Sign in with an authorized campus staff, verifier, manager, or admin account to access operations."
            actionLabel="Sign in with authorized account"
            actionHref="/sign-in?next=%2Fmanage"
          />
        </div>
      </div>
    );
  }

  const allowedTabs: Array<{ id: ConsoleTab; label: string; icon: typeof BarChart3 }> = [
    { id: "overview", label: "Overview & Analytics", icon: BarChart3 },
    { id: "submissions", label: "Submissions Inbox", icon: Inbox },
    ...(hasPermission(user.role, "claims:review") || hasPermission(user.role, "items:operate")
      ? [{ id: "operations" as const, label: "Operations & Claims", icon: PackageCheck }]
      : []),
    ...(hasPermission(user.role, "people:read") ? [{ id: "people" as const, label: "People & Roles", icon: Users }] : []),
    ...(hasPermission(user.role, "audit:read") ? [{ id: "privacy" as const, label: "Privacy Controls", icon: Lock }] : []),
    ...(hasPermission(user.role, "audit:read") ? [{ id: "audit" as const, label: "Audit Log", icon: ShieldCheck }] : []),
  ];

  const maxCat = Math.max(1, ...(overview?.charts.byCategory.map((c) => c.count) ?? [1]));
  const maxBld = Math.max(1, ...(overview?.charts.byBuilding.map((b) => b.count) ?? [1]));

  return (
    <div className={styles.pageSurface}>
      <div className={styles.contentShell}>
        <PageHeader
          breadcrumbs={[{ label: "Home", href: "/" }, { label: "Management Console" }]}
          eyebrow={<>Role-Gated Operations · <RoleBadge role={user.role} /></>}
          title="Campus Management Console"
          subtitle={`Signed in as ${user.name} (${user.email}). Permissions strictly follow the ${user.role} access matrix.`}
        />

        <div className="campus-tablist" role="tablist" aria-label="Management console views" style={{ marginBottom: 24 }}>
          {allowedTabs.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              role="tab"
              type="button"
              className="campus-tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
            >
              <Icon size={15} aria-hidden="true" /> {label}
            </button>
          ))}
        </div>

        {tab === "overview" && overview && (
          <div style={{ display: "grid", gap: 22 }}>
            {/* Bento KPI Count-ups */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 14 }}>
              {[
                ["Total Reports", overview.kpis.totalReported, "", "#7dd3fc"],
                ["Open Found", overview.kpis.openFound, "", "#5eead4"],
                ["Returned Items", overview.kpis.returnedCount, "", "#86efac"],
                ["Return Rate", overview.kpis.returnRate, "%", "#ffe08a"],
                ["Avg Return Time", overview.kpis.avgHoursToReturn, "h", "#f5c04a"],
                ["Pending Claims", overview.kpis.pendingClaims, "", "#fdba74"],
              ].map(([label, val, suffix, color]) => (
                <SpotlightCard key={String(label)} style={{ padding: 20, borderRadius: 28 }}>
                  <div style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 4 }}>{label}</div>
                  <strong style={{ fontSize: 30, fontWeight: 760, color: String(color), letterSpacing: "-0.04em" }}>
                    <CountUpNumber value={Number(val)} suffix={String(suffix)} />
                  </strong>
                </SpotlightCard>
              ))}
            </div>

            {/* Operational SLA / Near-Expiry / Unmatched Alerts */}
            <SpotlightCard style={{ padding: 22, borderRadius: 28 }}>
              <h2 style={{ margin: "0 0 12px", fontSize: 18, display: "flex", alignItems: "center", gap: 8 }}>
                <AlertTriangle size={17} color="#f5c04a" /> SLA &amp; Governance Alerts
              </h2>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))", gap: 12, fontSize: 13 }}>
                <div style={{ padding: 14, borderRadius: 18, background: "rgb(251 146 60 / 12%)", border: "1px solid rgb(251 146 60 / 32%)" }}>
                  <strong style={{ color: "#fdba74" }}>{overview.alerts.claimsOver24h.length} Claims &gt; 24h SLA</strong>
                  <div style={{ color: "var(--text-muted)", marginTop: 4 }}>
                    {overview.alerts.claimsOver24h.slice(0, 3).map((c) => `${c.referenceCode} (${c.ageHours}h)`).join(", ") || "All within SLA"}
                  </div>
                </div>
                <div style={{ padding: 14, borderRadius: 18, background: "rgb(245 192 74 / 12%)", border: "1px solid rgb(245 192 74 / 32%)" }}>
                  <strong style={{ color: "#ffe08a" }}>{overview.alerts.nearExpiry.length} Items Near Retention Limit</strong>
                  <div style={{ color: "var(--text-muted)", marginTop: 4 }}>
                    {overview.alerts.nearExpiry.slice(0, 3).map((i) => `${i.referenceCode} (${i.ageDays}d)`).join(", ") || "None near expiry"}
                  </div>
                </div>
                <div style={{ padding: 14, borderRadius: 18, background: "rgb(58 179 248 / 12%)", border: "1px solid rgb(58 179 248 / 32%)" }}>
                  <strong style={{ color: "#7dd3fc" }}>{overview.alerts.unmatchedOver7d.length} Unmatched &gt; 7 Days</strong>
                  <div style={{ color: "var(--text-muted)", marginTop: 4 }}>
                    {overview.alerts.unmatchedOver7d.slice(0, 3).map((i) => i.referenceCode).join(", ") || "Up to date"}
                  </div>
                </div>
              </div>
            </SpotlightCard>

            {/* Bento Charts & Activity Feed */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 18 }}>
              <SpotlightCard style={{ padding: 22, borderRadius: 28 }}>
                <h2 style={{ margin: "0 0 12px", fontSize: 17 }}>Building Hotspots</h2>
                <div style={{ display: "grid", gap: 8 }}>
                  {overview.charts.byBuilding.slice(0, 6).map((b) => (
                    <div key={b.building} style={{ display: "grid", gap: 4, fontSize: 12.5 }}>
                      <div style={{ display: "flex", justifyContent: "space-between" }}>
                        <span>{b.building}</span><strong>{b.count}</strong>
                      </div>
                      <div style={{ height: 6, borderRadius: 999, background: "rgb(255 255 255 / 10%)" }}>
                        <div style={{ width: `${Math.round((b.count / maxBld) * 100)}%`, height: "100%", borderRadius: 999, background: "linear-gradient(90deg, #ffe08a, #f5c04a)" }} />
                      </div>
                    </div>
                  ))}
                </div>
              </SpotlightCard>

              <SpotlightCard style={{ padding: 22, borderRadius: 28 }}>
                <h2 style={{ margin: "0 0 12px", fontSize: 17 }}>Category Volume</h2>
                <div style={{ display: "grid", gap: 8 }}>
                  {overview.charts.byCategory.slice(0, 6).map((c) => (
                    <div key={c.category} style={{ display: "grid", gap: 4, fontSize: 12.5 }}>
                      <div style={{ display: "flex", justifyContent: "space-between" }}>
                        <span>{c.category}</span><strong>{c.count}</strong>
                      </div>
                      <div style={{ height: 6, borderRadius: 999, background: "rgb(255 255 255 / 10%)" }}>
                        <div style={{ width: `${Math.round((c.count / maxCat) * 100)}%`, height: "100%", borderRadius: 999, background: "linear-gradient(90deg, #2dd4bf, #3ab3f8)" }} />
                      </div>
                    </div>
                  ))}
                </div>
              </SpotlightCard>

              <SpotlightCard style={{ padding: 22, borderRadius: 28 }}>
                <h2 style={{ margin: "0 0 12px", fontSize: 17, display: "flex", alignItems: "center", gap: 8 }}>
                  <Activity size={16} color="#5eead4" /> Live Activity Feed
                </h2>
                <div style={{ display: "grid", gap: 8, maxHeight: 230, overflowY: "auto" }} data-lenis-prevent>
                  {overview.activityFeed.map((a) => (
                    <div key={a.id} style={{ padding: "8px 10px", borderRadius: 12, background: "var(--bg-deep)", fontSize: 12 }}>
                      <strong style={{ color: "#ffe08a" }}>{a.action}</strong> by {a.actorEmail}
                      {a.reason && <div style={{ color: "var(--text-muted)", marginTop: 2 }}>Reason: {a.reason}</div>}
                    </div>
                  ))}
                </div>
              </SpotlightCard>
            </div>
          </div>
        )}

        {tab === "submissions" && <ManageSubmissionsTab userRole={user.role} />}
        {tab === "operations" && <ManageOperationsTab userRole={user.role} />}
        {tab === "people" && <ManagePeopleTab userRole={user.role} />}
        {tab === "privacy" && <ManagePrivacyTab userRole={user.role} />}
        {tab === "audit" && <ManageAuditTab userRole={user.role} />}
      </div>
    </div>
  );
}
