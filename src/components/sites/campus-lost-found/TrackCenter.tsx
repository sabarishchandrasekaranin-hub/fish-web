"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, BellRing, Compass, MapPin, Search } from "lucide-react";
import { ITEM_WORKFLOW_STEPS, workflowStepIndex } from "@/lib/campus/workflow";
import type { PublicItem } from "@/lib/campus/types";
import { useToast } from "@/components/ui/ToastProvider";
import { CategoryBadge, EmptyState, PageHeader, SpotlightCard, StatusChip, WorkflowStepper } from "@/components/ui/CampusUI";
import styles from "@/components/sites/campus-lost-found/Campus.module.css";

interface TrackResult {
  type: "item" | "claim";
  referenceCode: string;
  claimStatus?: string;
  custodyLocation?: string;
  item: PublicItem | null;
}

export default function TrackCenter({ initialCode = "" }: { initialCode?: string }) {
  const router = useRouter();
  const { pushToast } = useToast();
  const [codeInput, setCodeInput] = useState(initialCode);
  const [emailInput, setEmailInput] = useState("");
  const [result, setResult] = useState<TrackResult | null>(null);
  const [loading, setLoading] = useState(Boolean(initialCode));
  const [error, setError] = useState("");
  const [subscribing, setSubscribing] = useState(false);

  async function lookup(code: string) {
    const clean = code.trim().toUpperCase();
    if (!clean) return;
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`/api/track/${encodeURIComponent(clean)}`, { cache: "no-store" });
      const data = (await response.json()) as TrackResult & { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Reference code not found.");
      setResult(data);
    } catch (err) {
      setResult(null);
      setError(err instanceof Error ? err.message : "Reference code not found.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!initialCode) return;
    const t = window.setTimeout(() => { void lookup(initialCode); }, 0);
    return () => window.clearTimeout(t);
  }, [initialCode]);

  function onSearch(event: FormEvent) {
    event.preventDefault();
    const clean = codeInput.trim().toUpperCase();
    if (!clean) return;
    router.push(`/track/${encodeURIComponent(clean)}`);
  }

  async function subscribeUpdates(event: FormEvent) {
    event.preventDefault();
    if (!result || !emailInput.trim()) return;
    setSubscribing(true);
    try {
      const res = await fetch(`/api/track/${encodeURIComponent(result.referenceCode)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: emailInput.trim() }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? "Could not subscribe.");
      setEmailInput("");
      pushToast("Subscribed to updates", `Email alerts enabled for ${result.referenceCode}.`, "success");
    } catch (err) {
      pushToast("Subscription error", err instanceof Error ? err.message : "Failed to subscribe.", "error");
    } finally {
      setSubscribing(false);
    }
  }

  return (
    <div className={styles.pageSurface}>
      <div className={styles.contentShell}>
        <PageHeader
          breadcrumbs={[{ label: "Home", href: "/" }, { label: "Track Reference" }]}
          eyebrow={<><Compass size={13} aria-hidden="true" /> Public Reference Tracker</>}
          title="Track your report or claim live."
          subtitle="Enter any Campus Lost & Found reference code (e.g., LF-2026-10401 or CLM-2026-20101) to view status milestones and subscribe for email updates."
        />

        <SpotlightCard style={{ padding: 20, marginBottom: 24 }}>
          <form onSubmit={onSearch} style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
            <div style={{ position: "relative", flex: "1 1 260px" }}>
              <Search size={16} style={{ position: "absolute", left: 14, top: 14, color: "var(--text-muted)" }} aria-hidden="true" />
              <input
                aria-label="Reference code"
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value)}
                placeholder="Enter reference code (e.g., LF-2026-10401)"
                style={{ width: "100%", minHeight: 44, padding: "0 14px 0 40px", borderRadius: 12, background: "var(--bg-deep)", border: "1px solid var(--border-subtle)", color: "var(--text-primary)", fontSize: 14.5 }}
              />
            </div>
            <button type="submit" className={styles.button}>Check Status <ArrowRight size={15} /></button>
          </form>
        </SpotlightCard>

        {loading ? (
          <div className="campus-skeleton" style={{ height: 220 }} />
        ) : error ? (
          <EmptyState title="No record matched that code" description={error} actionLabel="Browse public board" actionHref="/browse" />
        ) : result ? (
          <div style={{ display: "grid", gap: 20 }}>
            <SpotlightCard style={{ padding: 24, display: "grid", gap: 18 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 12 }}>
                <div>
                  <span style={{ fontSize: 12, fontWeight: 700, color: "#3ab3f8", letterSpacing: "0.06em" }}>{result.referenceCode}</span>
                  <h2 style={{ margin: "4px 0 0", fontSize: 24, fontWeight: 680 }}>{result.item?.title ?? "Campus Submission"}</h2>
                </div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {result.item && <StatusChip status={result.item.status} />}
                  {result.claimStatus && <StatusChip status={result.claimStatus} />}
                  {result.item && <CategoryBadge category={result.item.category} />}
                </div>
              </div>

              {result.item && (
                <WorkflowStepper
                  steps={ITEM_WORKFLOW_STEPS.map((s) => s.label)}
                  currentIndex={workflowStepIndex(result.item.status)}
                />
              )}

              <div style={{ display: "flex", flexWrap: "wrap", gap: 16, fontSize: 13.5, color: "var(--text-muted)" }}>
                <span><MapPin size={14} style={{ display: "inline", marginRight: 6 }} />Custody: <strong style={{ color: "var(--text-primary)" }}>{result.custodyLocation || result.item?.building || "Main Hub"}</strong></span>
                {result.item && (
                  <Link href={`/items/${result.item.id}`} style={{ color: "#3ab3f8", fontWeight: 620 }}>
                    Open public dossier →
                  </Link>
                )}
              </div>
            </SpotlightCard>

            <SpotlightCard style={{ padding: 22 }}>
              <h3 style={{ margin: "0 0 8px", fontSize: 17, display: "flex", alignItems: "center", gap: 8 }}>
                <BellRing size={16} color="#2dd4bf" aria-hidden="true" /> Email notifications for {result.referenceCode}
              </h3>
              <p style={{ margin: "0 0 12px", fontSize: 13.5, color: "var(--text-muted)" }}>
                Receive an automatic message whenever staff verify ownership or schedule a pickup slot.
              </p>
              <form onSubmit={subscribeUpdates} style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
                <input
                  type="email"
                  required
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  placeholder="student@campus.edu"
                  style={{ flex: "1 1 240px", minHeight: 42, padding: "0 14px", borderRadius: 12, background: "var(--bg-deep)", border: "1px solid var(--border-subtle)", color: "var(--text-primary)" }}
                />
                <button type="submit" className={styles.buttonSecondary} disabled={subscribing}>
                  {subscribing ? "Saving..." : "Notify me on changes"}
                </button>
              </form>
            </SpotlightCard>
          </div>
        ) : (
          <EmptyState
            title="Look up any LF-2026 or CLM-2026 code"
            description="Sample seeded codes you can test right now: LF-2026-10401, LF-2026-10408, or CLM-2026-20101."
          />
        )}
      </div>
    </div>
  );
}
