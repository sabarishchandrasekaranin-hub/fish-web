"use client";

import { useEffect, useState, type FormEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowLeft, ArrowRight, Building2, CalendarDays, Clock, LockKeyhole, MapPin, ShieldCheck } from "lucide-react";
import { getBuildingConfig, isDeskOpenNow } from "@/lib/campus/buildings";
import { getCategoryMeta } from "@/lib/campus/categories";
import { ITEM_WORKFLOW_STEPS, workflowStepIndex } from "@/lib/campus/workflow";
import type { PublicItem, SafeUser } from "@/lib/campus/types";
import { useToast } from "@/components/ui/ToastProvider";
import { CategoryBadge, EmptyState, PageHeader, SpotlightCard, StatusChip, WorkflowStepper } from "@/components/ui/CampusUI";
import ItemCard from "@/components/sites/campus-lost-found/ItemCard";
import styles from "@/components/sites/campus-lost-found/Campus.module.css";

interface ItemResponse { item?: PublicItem; similarItems?: PublicItem[]; error?: string }
interface ClaimResponse { claim?: { id: string; referenceCode: string; status: string }; error?: string }

export default function ItemDetail({ itemId }: { itemId: string }) {
  const router = useRouter();
  const { pushToast } = useToast();
  const [item, setItem] = useState<PublicItem | null>(null);
  const [similarItems, setSimilarItems] = useState<PublicItem[]>([]);
  const [user, setUser] = useState<SafeUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [claimAnswers, setClaimAnswers] = useState<string[]>(["", ""]);
  const [claimSuccessRef, setClaimSuccessRef] = useState("");
  const [claimError, setClaimError] = useState("");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      fetch(`/api/items/${encodeURIComponent(itemId)}`, { cache: "no-store", signal: controller.signal }).then(async (response) => {
        const result = (await response.json()) as ItemResponse;
        if (!response.ok || !result.item) throw new Error(result.error ?? "Item not found.");
        return result;
      }),
      fetch("/api/auth/me", { cache: "no-store", signal: controller.signal }).then((response) => response.json() as Promise<{ user: SafeUser | null }>),
    ])
      .then(([detail, auth]) => {
        if (controller.signal.aborted) return;
        setItem(detail.item ?? null);
        setSimilarItems(detail.similarItems ?? []);
        setUser(auth.user);
      })
      .catch((fetchError: unknown) => {
        if (!controller.signal.aborted && fetchError instanceof Error) setError(fetchError.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [itemId]);

  async function submitClaim(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user || !item) {
      router.push(`/sign-in?next=${encodeURIComponent(`/items/${itemId}`)}`);
      return;
    }
    const cleanAnswers = claimAnswers.map((a) => a.trim()).filter(Boolean);
    if (!cleanAnswers.length) {
      setClaimError("Answer at least one ownership verification question.");
      return;
    }
    setPending(true);
    setClaimError("");
    try {
      const response = await fetch("/api/claims", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemId: item.id, answers: cleanAnswers }),
      });
      const result = (await response.json()) as ClaimResponse;
      if (!response.ok || !result.claim) throw new Error(result.error ?? "The claim could not be submitted.");
      setClaimSuccessRef(result.claim.referenceCode);
      setClaimAnswers(["", ""]);
      pushToast("Claim submitted", `Reference ${result.claim.referenceCode} saved to your dashboard.`, "success");
    } catch (submitError) {
      setClaimError(submitError instanceof Error ? submitError.message : "The claim could not be submitted.");
    } finally {
      setPending(false);
    }
  }

  if (loading) {
    return (
      <div className={styles.pageSurface}>
        <div className={styles.contentShell}>
          <div className="campus-skeleton" style={{ height: 320 }} />
        </div>
      </div>
    );
  }

  if (error || !item) {
    return (
      <div className={styles.pageSurface}>
        <div className={styles.contentShell}>
          <EmptyState title="Report unavailable" description={error || "This report is no longer listed."} actionLabel="Back to Browse" actionHref="/browse" />
        </div>
      </div>
    );
  }

  const catMeta = getCategoryMeta(item.category);
  const buildingInfo = getBuildingConfig(item.building || item.location);
  const openNow = isDeskOpenNow(buildingInfo);
  const stepIdx = workflowStepIndex(item.status);
  const dateStr = new Intl.DateTimeFormat("en", { dateStyle: "long" }).format(new Date(item.occurredAt));

  return (
    <div className={styles.pageSurface}>
      <div className={styles.contentShell}>
        <PageHeader
          breadcrumbs={[{ label: "Home", href: "/" }, { label: "Browse", href: "/browse" }, { label: item.referenceCode }]}
          eyebrow={<>{item.referenceCode} · {item.kind === "found" ? "Found item" : "Lost report"}</>}
          title={item.title}
          subtitle={`${item.building || item.location}${item.spot ? ` (${item.spot})` : ""} · Reported ${dateStr}`}
          actions={
            <Link className={styles.buttonSecondary} href="/browse">
              <ArrowLeft size={14} /> Back to board
            </Link>
          }
        />

        <div style={{ marginBottom: 24 }}>
          <WorkflowStepper steps={ITEM_WORKFLOW_STEPS.map((s) => s.label)} currentIndex={stepIdx} />
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.15fr) minmax(0, 1fr)", gap: 24, alignItems: "start" }} className="campus-detail-grid">
          {/* Left column: Photo morph target + public summary + desk mini-info */}
          <div style={{ display: "grid", gap: 20 }}>
            <SpotlightCard style={{ overflow: "hidden", padding: 0 }}>
              <Image
                src={item.imageUrl || item.illustrationUrl}
                alt={item.title}
                width={900}
                height={560}
                unoptimized
                style={{
                  width: "100%",
                  height: 360,
                  objectFit: "cover",
                  viewTransitionName: `item-hero-${item.id}`,
                }}
              />
              <div style={{ padding: 22, display: "grid", gap: 14 }}>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  <StatusChip status={item.kind} />
                  <StatusChip status={item.status} />
                  <CategoryBadge category={item.category} />
                </div>
                <p style={{ margin: 0, fontSize: 15.5, lineHeight: 1.7, color: "var(--text-primary)" }}>{item.description}</p>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10, padding: 14, borderRadius: 14, background: "var(--bg-deep)", border: "1px solid var(--border-subtle)", fontSize: 13 }}>
                  <div><span style={{ color: "var(--text-muted)" }}>Reference</span><br /><strong>{item.referenceCode}</strong></div>
                  <div><span style={{ color: "var(--text-muted)" }}>Brand / Color</span><br /><strong>{item.brand ?? "—"} / {item.color ?? "—"}</strong></div>
                  <div><span style={{ color: "var(--text-muted)" }}>Condition</span><br /><strong>{item.condition ?? "Good"}</strong></div>
                  <div><span style={{ color: "var(--text-muted)" }}>Approx. Time</span><br /><strong>{item.approximateTime ?? "Not noted"}</strong></div>
                </div>
              </div>
            </SpotlightCard>

            <SpotlightCard style={{ padding: 20 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, marginBottom: 12 }}>
                <h2 style={{ margin: 0, fontSize: 17, fontWeight: 660, display: "flex", alignItems: "center", gap: 8 }}>
                  <Building2 size={17} color="#3ab3f8" aria-hidden="true" /> {buildingInfo.deskName}
                </h2>
                <span style={{ fontSize: 12, fontWeight: 650, color: openNow ? "#2dd4bf" : "#f8858d" }}>
                  {openNow ? "Desk Open Now" : "Desk Currently Closed"}
                </span>
              </div>
              <div style={{ display: "grid", gap: 6, fontSize: 13.5, color: "var(--text-muted)", marginBottom: 14 }}>
                <div><MapPin size={13} style={{ display: "inline", marginRight: 6 }} />{buildingInfo.name} · {buildingInfo.deskLocation}</div>
                <div><Clock size={13} style={{ display: "inline", marginRight: 6 }} />{buildingInfo.hoursLabel}</div>
                <div><CalendarDays size={13} style={{ display: "inline", marginRight: 6 }} />{buildingInfo.pickupNote}</div>
              </div>
              <Link className={styles.buttonSecondary} href="/map">
                Open on Interactive Campus Map <ArrowRight size={14} />
              </Link>
            </SpotlightCard>
          </div>

          {/* Right column: Claim verification challenge / lost sighting CTA */}
          <SpotlightCard style={{ padding: 24 }}>
            {item.kind === "found" ? (
              claimSuccessRef ? (
                <div style={{ display: "grid", gap: 14, textAlign: "center", padding: "18px 8px" }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: "#2dd4bf", letterSpacing: "0.08em", textTransform: "uppercase" }}>Claim Recorded</div>
                  <h2 style={{ margin: 0, fontSize: 24, fontWeight: 680 }}>Verification Under Review</h2>
                  <p style={{ margin: 0, fontSize: 14, color: "var(--text-muted)", lineHeight: 1.6 }}>
                    Claim reference <strong style={{ color: "#bee6fc" }}>{claimSuccessRef}</strong> is queued for a trained campus verifier. Check status updates inside My Dashboard.
                  </p>
                  <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap", marginTop: 6 }}>
                    <Link className={styles.button} href="/dashboard">Open My Dashboard <ArrowRight size={14} /></Link>
                    <Link className={styles.buttonSecondary} href={`/track/${claimSuccessRef}`}>Track claim status</Link>
                  </div>
                </div>
              ) : (
                <form onSubmit={submitClaim} style={{ display: "grid", gap: 16 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <LockKeyhole size={18} color="#3ab3f8" aria-hidden="true" />
                    <h2 style={{ margin: 0, fontSize: 20, fontWeight: 670 }}>Claim this found item</h2>
                  </div>
                  <p style={{ margin: 0, fontSize: 13.5, color: "var(--text-muted)", lineHeight: 1.6 }}>
                    Your answers are encrypted on the server and visible only to an authorized Verifier after logging an audit reason.
                  </p>

                  {catMeta.verificationPrompts.map((promptText, idx) => (
                    <label key={promptText} style={{ display: "grid", gap: 6, fontSize: 13, color: "var(--text-primary)", fontWeight: 560 }}>
                      <span>Question {idx + 1}: {promptText}</span>
                      <textarea
                        rows={2}
                        required={idx === 0}
                        value={claimAnswers[idx] ?? ""}
                        onChange={(e) => {
                          const copy = [...claimAnswers];
                          copy[idx] = e.target.value;
                          setClaimAnswers(copy);
                        }}
                        placeholder="Describe a private detail only the rightful owner would know..."
                        style={{ padding: 12, borderRadius: 12, background: "var(--bg-deep)", border: "1px solid var(--border-subtle)", color: "var(--text-primary)", fontSize: 13.5 }}
                      />
                    </label>
                  ))}

                  {claimError && (
                    <div role="alert" style={{ display: "flex", gap: 8, alignItems: "center", padding: "10px 12px", borderRadius: 12, background: "rgb(248 133 141 / 14%)", border: "1px solid rgb(248 133 141 / 35%)", color: "#f8858d", fontSize: 13 }}>
                      <AlertCircle size={15} /> <span>{claimError}</span>
                    </div>
                  )}

                  <button type="submit" className={styles.button} disabled={pending} style={{ justifyContent: "center" }}>
                    <ShieldCheck size={16} aria-hidden="true" />
                    {pending ? "Submitting encrypted claim..." : user ? "Submit ownership claim" : "Sign in to submit claim"}
                  </button>
                </form>
              )
            ) : (
              <div style={{ display: "grid", gap: 14 }}>
                <h2 style={{ margin: 0, fontSize: 20, fontWeight: 670 }}>Spotted this lost item?</h2>
                <p style={{ margin: 0, fontSize: 14, color: "var(--text-muted)", lineHeight: 1.65 }}>
                  If you found an item matching this description around {buildingInfo.name}, submit a Found Item report so our matching engine connects both reports privately.
                </p>
                <Link className={styles.button} href={`/report/found?building=${encodeURIComponent(item.building)}`}>
                  Report found near {buildingInfo.shortCode} <ArrowRight size={15} />
                </Link>
              </div>
            )}
          </SpotlightCard>
        </div>

        {similarItems.length > 0 && (
          <section style={{ marginTop: 44 }} aria-labelledby="similar-heading">
            <h2 id="similar-heading" style={{ fontSize: 22, fontWeight: 670, margin: "0 0 18px" }}>
              Similar campus reports ({item.category})
            </h2>
            <div className={styles.grid}>
              {similarItems.map((sim) => <ItemCard key={sim.id} item={sim} />)}
            </div>
          </section>
        )}
      </div>

      <style>{`
        @media (max-width: 900px) {
          .campus-detail-grid { grid-template-columns: 1fr !important; }
        }
      `}</style>
    </div>
  );
}
