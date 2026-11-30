import Link from "next/link";
import { ArrowRight, CheckCircle2, FileSearch, KeyRound, LockKeyhole, ShieldCheck, Sparkles } from "lucide-react";
import { BentoGrid, BentoTile } from "@/components/ui/BentoSystem";
import { PageHeader } from "@/components/ui/CampusUI";
import styles from "@/components/sites/campus-lost-found/Campus.module.css";

export const metadata = {
  title: "How It Works | Fish Web",
  description: "Step-by-step lifecycle, ownership verification rules, 180-day retention policy, and privacy boundaries.",
};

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

        <BentoGrid>
          <BentoTile
            span={8}
            tone="cobalt"
            eyebrow="Step 01 · Encrypted Intake"
            title="File a clear report & seal private proof"
            action={<LockKeyhole size={20} color="#ffe08a" aria-hidden="true" />}
          >
            <p style={{ margin: 0, fontSize: 15, lineHeight: 1.65, color: "var(--text-muted)" }}>
              Public descriptions stay concise while distinctive scratches, lockscreens, or inner contents enter an AES-256-GCM encrypted store that never leaks into public feeds or search results.
            </p>
          </BentoTile>

          <BentoTile
            span={4}
            tone="gold"
            eyebrow="Step 02 · Matching"
            title="Automated similarity scoring"
            action={<Sparkles size={20} color="#1a1204" aria-hidden="true" />}
          >
            <p style={{ margin: 0, fontSize: 14, lineHeight: 1.55 }}>
              Reports are compared across category, building, keywords, and time proximity without revealing private facts.
            </p>
          </BentoTile>

          <BentoTile
            span={6}
            tone="raised"
            eyebrow="Step 03 · Ownership Review"
            title="Trained Verifier review & audit trail"
            action={<ShieldCheck size={20} color="#5eead4" aria-hidden="true" />}
          >
            <p style={{ margin: 0, fontSize: 14.5, lineHeight: 1.6, color: "var(--text-muted)" }}>
              Only authorized Verifiers and Admins may unmask private proof after submitting a formal reason written permanently to the immutable audit log.
            </p>
          </BentoTile>

          <BentoTile
            span={6}
            tone="navy"
            eyebrow="Step 04 · Desk Collection"
            title="One-time 6-digit QR handover pass"
            action={<KeyRound size={20} color="#ffe08a" aria-hidden="true" />}
          >
            <p style={{ margin: 0, fontSize: 14.5, lineHeight: 1.6, color: "var(--text-muted)" }}>
              Once approved, campus staff issue a time-bounded 6-digit PIN &amp; QR pass and record custody sign-off at the supervised desk.
            </p>
          </BentoTile>

          <BentoTile span={12} tone="raised" eyebrow="Governance & Retention Rules" title="Zero leaks. Accountable custody.">
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 16, fontSize: 14, color: "var(--text-muted)", lineHeight: 1.65 }}>
              <div>
                <strong style={{ color: "var(--text-primary)", display: "flex", alignItems: "center", gap: 6, marginBottom: 4 }}>
                  <CheckCircle2 size={15} color="#5eead4" /> Public vs. Private Split
                </strong>
                Public boards and map pins never expose reporter email addresses, serial numbers, or secret ownership answers.
              </div>
              <div>
                <strong style={{ color: "var(--text-primary)", display: "flex", alignItems: "center", gap: 6, marginBottom: 4 }}>
                  <CheckCircle2 size={15} color="#ffe08a" /> Dual-Admin Disposal Sign-off
                </strong>
                Items retained past the configurable 180-day period require two separate administrator approvals before donation or disposal.
              </div>
              <div>
                <strong style={{ color: "var(--text-primary)", display: "flex", alignItems: "center", gap: 6, marginBottom: 4 }}>
                  <CheckCircle2 size={15} color="#7dd3fc" /> EXIF &amp; File Hygiene
                </strong>
                Uploaded item photos are re-encoded cleanly, stripping camera GPS coordinates and hidden device metadata automatically.
              </div>
            </div>
          </BentoTile>
        </BentoGrid>
      </div>
    </div>
  );
}
