import Link from "next/link";
import { ArrowRight, CheckCircle2, FileSearch, KeyRound, LockKeyhole, ShieldCheck, Sparkles } from "lucide-react";
import { PageHeader, SpotlightCard } from "@/components/ui/CampusUI";
import styles from "@/components/sites/campus-lost-found/Campus.module.css";

export const metadata = {
  title: "How It Works | Campus Lost & Found",
  description: "Step-by-step lifecycle, ownership verification rules, 180-day retention policy, and privacy boundaries.",
};

const steps = [
  ["01", "File a clear report & seal private proof", "Public descriptions stay concise while distinctive scratches, lockscreens, or inner contents enter an AES-256-GCM encrypted store.", LockKeyhole],
  ["02", "Automated campus similarity scoring", "Reports are compared across category, campus building, keywords, and date proximity. Possible matches notify you privately without leaking clues.", Sparkles],
  ["03", "Trained Verifier review & audit trail", "Only authorized Verifiers and Admins may unmask private proof after submitting a formal reason that is written permanently to the audit log.", ShieldCheck],
  ["04", "One-time 6-digit QR handover pass", "Once approved, campus staff issue a time-bounded 6-digit code & QR pass and log chain-of-custody at collection.", KeyRound],
] as const;

export default function HowItWorksPage() {
  return (
    <div className={styles.pageSurface}>
      <div className={styles.contentShell}>
        <PageHeader
          breadcrumbs={[{ label: "Home", href: "/" }, { label: "How it works" }]}
          eyebrow={<><FileSearch size={13} aria-hidden="true" /> Campus Service Lifecycle</>}
          title="From report to supervised return."
          subtitle="Understand our privacy architecture, custody timelines, 180-day retention standards, and ownership verification rules."
          actions={
            <>
              <Link className={styles.button} href="/report/lost" prefetch={false}>Report lost item <ArrowRight size={14} /></Link>
              <Link className={styles.buttonSecondary} href="/help" prefetch={false}>Open Help &amp; Privacy FAQ</Link>
            </>
          }
        />

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 18, marginBottom: 34 }}>
          {steps.map(([num, title, desc, Icon]) => (
            <SpotlightCard key={num} style={{ padding: 22, display: "grid", gap: 10 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: 12, fontWeight: 740, color: "#3ab3f8", letterSpacing: "0.08em" }}>STEP {num}</span>
                <Icon size={18} color="#2dd4bf" aria-hidden="true" />
              </div>
              <h2 style={{ margin: 0, fontSize: 18, fontWeight: 670 }}>{title}</h2>
              <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.65, color: "var(--text-muted)" }}>{desc}</p>
            </SpotlightCard>
          ))}
        </div>

        <SpotlightCard style={{ padding: 26 }}>
          <h2 style={{ margin: "0 0 12px", fontSize: 21, fontWeight: 680 }}>Governance &amp; Retention Rules</h2>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 16, fontSize: 14, color: "var(--text-muted)", lineHeight: 1.65 }}>
            <div>
              <strong style={{ color: "var(--text-primary)", display: "flex", alignItems: "center", gap: 6, marginBottom: 4 }}>
                <CheckCircle2 size={15} color="#2dd4bf" /> Public vs. Private Split
              </strong>
              Public boards and map pins never expose reporter email addresses, serial numbers, or secret ownership answers.
            </div>
            <div>
              <strong style={{ color: "var(--text-primary)", display: "flex", alignItems: "center", gap: 6, marginBottom: 4 }}>
                <CheckCircle2 size={15} color="#3ab3f8" /> Dual-Admin Disposal Sign-off
              </strong>
              Items retained past the configurable 180-day period require two separate administrator approvals before donation or disposal.
            </div>
            <div>
              <strong style={{ color: "var(--text-primary)", display: "flex", alignItems: "center", gap: 6, marginBottom: 4 }}>
                <CheckCircle2 size={15} color="#8a6fd7" /> EXIF &amp; File Hygiene
              </strong>
              Uploaded item photos are re-encoded to WebP cleanly, stripping camera GPS coordinates and hidden device metadata automatically.
            </div>
          </div>
        </SpotlightCard>
      </div>
    </div>
  );
}
