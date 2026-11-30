"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, Clock, HelpCircle, LockKeyhole, Search, Send, ShieldAlert } from "lucide-react";
import { CAMPUS_BUILDINGS, isDeskOpenNow } from "@/lib/campus/buildings";
import { DPDP_NOTICE_VERSION } from "@/lib/campus/types";
import { useToast } from "@/components/ui/ToastProvider";
import { PageHeader, SpotlightCard } from "@/components/ui/CampusUI";
import styles from "@/components/sites/campus-lost-found/Campus.module.css";

const FAQS = [
  { q: "What makes a verification clue strong?", a: "Include details unseen from the outside: lock-screen wallpaper descriptions, engravings, stickers inside a compartment, exact coin/card slot items, or course name inside a notebook." },
  { q: "Who can view my private verification details?", a: "Only authorized Ownership Verifiers and Admins after entering a written reason, which is permanently logged in the audit ledger. General staff and public visitors never see them." },
  { q: "How long are found items held at campus desks?", a: "Low-value items move to Student Center Main Vault after 24-48 hours and remain claimable for the configured 180-day retention cycle." },
  { q: "Can I collect an item without my student ID?", a: "Present your student/campus photo ID along with the 6-digit pickup PIN unlocked inside My Dashboard." },
  { q: "How do I withdraw my DPDP data consent or erase old info?", a: "Open My Dashboard -> Privacy & DPDP Rights to withdraw consent or submit an anonymisation request directly to campus administrators." },
];

type HelpTab = "faq" | "privacy" | "safety" | "contact";

export default function HelpCenterClient() {
  const searchParams = useSearchParams();
  const { pushToast } = useToast();
  const urlTab = searchParams.get("tab");
  const initialUrlTab: HelpTab = urlTab === "privacy" || urlTab === "safety" || urlTab === "contact" || urlTab === "faq" ? urlTab : "faq";
  const [selectedTab, setSelectedTab] = useState<HelpTab | null>(null);
  const tab = selectedTab ?? initialUrlTab;
  const setTab = (next: HelpTab) => setSelectedTab(next);
  const [faqQuery, setFaqQuery] = useState("");
  const [contactName, setContactName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [contactCategory, setContactCategory] = useState("Missing Urgent Item");
  const [contactSubject, setContactSubject] = useState("");
  const [contactMessage, setContactMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [ticketRef, setTicketRef] = useState("");

  const filteredFaqs = useMemo(() => {
    const q = faqQuery.trim().toLowerCase();
    if (!q) return FAQS;
    return FAQS.filter((item) => item.q.toLowerCase().includes(q) || item.a.toLowerCase().includes(q));
  }, [faqQuery]);

  async function submitHelp(event: FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/help", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: contactName,
          email: contactEmail,
          category: contactCategory,
          subject: contactSubject,
          message: contactMessage,
        }),
      });
      const data = (await res.json()) as { ticket?: { referenceCode: string }; error?: string };
      if (!res.ok || !data.ticket) throw new Error(data.error ?? "Failed to send message.");
      setTicketRef(data.ticket.referenceCode);
      setContactSubject("");
      setContactMessage("");
      pushToast("Help desk message received", `Ticket ${data.ticket.referenceCode} routed to campus staff.`, "success");
    } catch (err) {
      pushToast("Submission failed", err instanceof Error ? err.message : "Could not send inquiry.", "error");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className={styles.pageSurface}>
      <div className={styles.contentShell}>
        <PageHeader
          breadcrumbs={[{ label: "Home", href: "/" }, { label: "Help Center" }]}
          eyebrow={<><HelpCircle size={13} aria-hidden="true" /> Campus Support &amp; DPDP</>}
          title="Help desk, privacy & safety."
          subtitle="Instant answers, campus privacy safeguards, safe collection guidance, and direct contact with campus security."
        />

        <div className="campus-tablist" role="tablist" aria-label="Help center sections" style={{ marginBottom: 24 }}>
          {([
            ["faq", "Instant FAQ"],
            ["privacy", "Privacy & DPDP"],
            ["safety", "Safety & Desk Hours"],
            ["contact", "Contact Desk"],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              id={`tab-${key}`}
              role="tab"
              type="button"
              className="campus-tab"
              aria-selected={tab === key}
              aria-controls={`panel-${key}`}
              onClick={() => setTab(key)}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === "faq" && (
          <section id="panel-faq" role="tabpanel" aria-labelledby="tab-faq" style={{ display: "grid", gap: 16 }}>
            <div style={{ position: "relative", maxWidth: 460 }}>
              <Search size={16} style={{ position: "absolute", left: 14, top: 14, color: "var(--text-muted)" }} aria-hidden="true" />
              <input
                type="search"
                aria-label="Filter frequently asked questions"
                value={faqQuery}
                onChange={(e) => setFaqQuery(e.target.value)}
                placeholder="Filter questions (e.g., privacy, pickup, ID)..."
                style={{ width: "100%", minHeight: 44, padding: "0 14px 0 40px", borderRadius: 12, background: "var(--surface-card)", border: "1px solid var(--border-subtle)", color: "var(--text-primary)" }}
              />
            </div>
            <div className={styles.faqList}>
              {filteredFaqs.map((item) => (
                <details className={styles.faq} key={item.q} open>
                  <summary>{item.q}</summary>
                  <p>{item.a}</p>
                </details>
              ))}
            </div>
          </section>
        )}

        {tab === "privacy" && (
          <section id="panel-privacy" role="tabpanel" aria-labelledby="tab-privacy">
            <SpotlightCard style={{ padding: 26, display: "grid", gap: 16 }}>
              <h2 style={{ margin: 0, fontSize: 22, display: "flex", alignItems: "center", gap: 8 }}>
                <LockKeyhole size={19} color="#3ab3f8" /> Digital Personal Data Protection ({DPDP_NOTICE_VERSION})
              </h2>
              <p style={{ margin: 0, fontSize: 14.5, lineHeight: 1.7, color: "var(--text-muted)" }}>
                <strong>Data collected &amp; specific purpose:</strong> Fish Web (Lost &amp; Found) collects your campus name, email, department, report descriptors, optional stripped WebP images, and encrypted ownership answers strictly for reuniting lost property, verifying lawful claims, and maintaining auditable handover records.
              </p>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 14 }}>
                <div style={{ padding: 14, borderRadius: 12, background: "var(--bg-deep)" }}>
                  <strong>Field-level Masking &amp; Reason Audit</strong>
                  <p style={{ margin: "6px 0 0", fontSize: 13, color: "var(--text-muted)" }}>Unmasking private clues requires a Verifier or Admin role and logs an immutable audit entry with a written justification.</p>
                </div>
                <div style={{ padding: 14, borderRadius: 12, background: "var(--bg-deep)" }}>
                  <strong>Parental Consent for Under-18</strong>
                  <p style={{ margin: "6px 0 0", fontSize: 13, color: "var(--text-muted)" }}>Minors enrolling on campus specify a parent/guardian contact recorded inside the immutable consent ledger.</p>
                </div>
                <div style={{ padding: 14, borderRadius: 12, background: "var(--bg-deep)" }}>
                  <strong>Consent Withdrawal &amp; Erasure</strong>
                  <p style={{ margin: "6px 0 0", fontSize: 13, color: "var(--text-muted)" }}>Users can withdraw consent or queue anonymisation anytime inside My Dashboard.</p>
                </div>
              </div>
            </SpotlightCard>
          </section>
        )}

        {tab === "safety" && (
          <section id="panel-safety" role="tabpanel" aria-labelledby="tab-safety" style={{ display: "grid", gap: 18 }}>
            <SpotlightCard style={{ padding: 22 }}>
              <h2 style={{ margin: "0 0 10px", fontSize: 19, display: "flex", alignItems: "center", gap: 8 }}>
                <ShieldAlert size={18} color="#2dd4bf" /> Supervised Collection Guidelines
              </h2>
              <ul style={{ margin: 0, paddingInlineStart: 18, color: "var(--text-muted)", lineHeight: 1.85, fontSize: 14 }}>
                <li>Always meet at an official Campus Security or Building Lost &amp; Found desk rather than private dormitories or off-campus spots.</li>
                <li>Never share passwords, PIN codes, or bank card numbers in public descriptions or verification prompts.</li>
                <li>Report missing passports, credit cards, or residence keycards urgently via Contact Desk so desks lock/hold immediately.</li>
              </ul>
            </SpotlightCard>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 14 }}>
              {CAMPUS_BUILDINGS.slice(0, 6).map((b) => {
                const open = isDeskOpenNow(b);
                return (
                  <SpotlightCard key={b.id} style={{ padding: 16 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                      <strong>{b.deskName}</strong>
                      <span style={{ fontSize: 11.5, fontWeight: 650, color: open ? "#2dd4bf" : "#f8858d" }}>{open ? "Open" : "Closed"}</span>
                    </div>
                    <div style={{ fontSize: 12.5, color: "var(--text-muted)" }}><Clock size={12} style={{ display: "inline", marginRight: 5 }} />{b.hoursLabel}</div>
                    <div style={{ fontSize: 12.5, color: "#bee6fc", marginTop: 4 }}>{b.deskLocation}</div>
                  </SpotlightCard>
                );
              })}
            </div>
          </section>
        )}

        {tab === "contact" && (
          <section id="panel-contact" role="tabpanel" aria-labelledby="tab-contact">
            <SpotlightCard style={{ padding: 26, maxWidth: 680 }}>
              {ticketRef ? (
                <div style={{ textAlign: "center", padding: 18 }}>
                  <CheckCircle2 size={36} color="#2dd4bf" style={{ margin: "0 auto 10px" }} />
                  <h2 style={{ margin: 0 }}>Message Received ({ticketRef})</h2>
                  <p style={{ color: "var(--text-muted)", margin: "8px 0 16px" }}>Your inquiry appears directly inside campus staff’s Submissions Inbox.</p>
                  <button type="button" className={styles.buttonSecondary} onClick={() => setTicketRef("")}>Send another message</button>
                </div>
              ) : (
                <form onSubmit={submitHelp} style={{ display: "grid", gap: 14 }}>
                  <h2 style={{ margin: 0, fontSize: 20 }}>Contact the Campus Help Desk</h2>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 210px), 1fr))", gap: 12 }}>
                    <label style={{ display: "grid", gap: 6, fontSize: 13 }}>
                      Your name
                      <input required value={contactName} onChange={(e) => setContactName(e.target.value)} style={{ minHeight: 40, padding: "0 12px", borderRadius: 10, background: "var(--bg-deep)", border: "1px solid var(--border-subtle)", color: "var(--text-primary)" }} />
                    </label>
                    <label style={{ display: "grid", gap: 6, fontSize: 13 }}>
                      Campus email
                      <input required type="email" value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} style={{ minHeight: 40, padding: "0 12px", borderRadius: 10, background: "var(--bg-deep)", border: "1px solid var(--border-subtle)", color: "var(--text-primary)" }} />
                    </label>
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 210px), 1fr))", gap: 12 }}>
                    <label style={{ display: "grid", gap: 6, fontSize: 13 }}>
                      Category
                      <select value={contactCategory} onChange={(e) => setContactCategory(e.target.value)} style={{ minHeight: 40, padding: "0 12px", borderRadius: 10, background: "var(--bg-deep)", border: "1px solid var(--border-subtle)", color: "var(--text-primary)" }}>
                        <option value="Missing Urgent Item">Missing Urgent Item</option>
                        <option value="Claim Verification">Claim Verification</option>
                        <option value="Handover Schedule">Handover Schedule</option>
                        <option value="Privacy / DPDP">Privacy / DPDP</option>
                        <option value="Technical Issue">Technical Issue</option>
                      </select>
                    </label>
                    <label style={{ display: "grid", gap: 6, fontSize: 13 }}>
                      Subject
                      <input required minLength={4} value={contactSubject} onChange={(e) => setContactSubject(e.target.value)} style={{ minHeight: 40, padding: "0 12px", borderRadius: 10, background: "var(--bg-deep)", border: "1px solid var(--border-subtle)", color: "var(--text-primary)" }} />
                    </label>
                  </div>
                  <label style={{ display: "grid", gap: 6, fontSize: 13 }}>
                    Message
                    <textarea required minLength={12} rows={4} value={contactMessage} onChange={(e) => setContactMessage(e.target.value)} style={{ padding: 12, borderRadius: 10, background: "var(--bg-deep)", border: "1px solid var(--border-subtle)", color: "var(--text-primary)" }} />
                  </label>
                  <button type="submit" className={styles.button} disabled={submitting} style={{ justifyContent: "center" }}>
                    <Send size={15} /> {submitting ? "Sending..." : "Send to Help Desk"}
                  </button>
                </form>
              )}
            </SpotlightCard>
          </section>
        )}
      </div>
    </div>
  );
}
