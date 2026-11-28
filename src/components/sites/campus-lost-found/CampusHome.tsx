"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowDown, ArrowRight, ArrowUpRight, Check, Compass, LockKeyhole, Search, ShieldCheck, Sparkles } from "lucide-react";
import type { PublicItem, PublicStats } from "@/lib/campus/types";
import { CountUpNumber } from "@/components/ui/CampusUI";
import ItemCard from "@/components/sites/campus-lost-found/ItemCard";
import styles from "@/components/sites/campus-lost-found/Campus.module.css";
import home from "@/components/sites/campus-lost-found/CampusExperience.module.css";

const HomeStage = dynamic(() => import("@/components/sites/campus-lost-found/HomeStage"), { ssr: false });

interface BoardResponse { items: PublicItem[]; total: number }

const steps = [
  { title: "Report what went missing", description: "Add a clear description, where and when it happened, plus one detail only you would know." },
  { title: "Look for a likely match", description: "Search the campus board. Our matching service compares public report details and dates." },
  { title: "Verify it's yours", description: "Submit private ownership details. They stay hidden from the board and public APIs." },
  { title: "Meet campus security", description: "After staff review, arrange a supervised handover and confirm it with a one-time code." },
];

const faqs = [
  { question: "Can everyone see the private details I add?", answer: "No. Distinctive marks and ownership answers are encrypted, stored separately and never added to public item data or search responses." },
  { question: "Does a suggested match mean the item is mine?", answer: "No. Similarity helps prioritize review without exposing private facts. Only authorized staff review ownership proof before approval." },
  { question: "How do I collect a found item?", answer: "Submit a claim with private verification details. Once approved, campus security issues a one-time handover code and confirms collection in person." },
  { question: "What happens to unclaimed items?", answer: "Retention queues ask for human review when custody windows age out. Disposal always requires two separate administrator approvals." },
];

export default function CampusHome({
  initialItems = [],
  initialStats = null,
}: {
  initialItems?: PublicItem[];
  initialStats?: PublicStats | null;
}) {
  const [items, setItems] = useState<PublicItem[]>(initialItems);
  const [stats, setStats] = useState<PublicStats | null>(initialStats);
  const [statsUnavailable, setStatsUnavailable] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/items?limit=3&sort=newest", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("Board unavailable");
        return (await response.json()) as BoardResponse;
      })
      .then((board) => {
        if (!controller.signal.aborted && Array.isArray(board.items)) setItems(board.items);
      })
      .catch(() => undefined);

    void fetch("/api/public/stats", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("Stats unavailable");
        const result = (await response.json()) as Partial<PublicStats>;
        if ([result.reported, result.returned, result.openFound, result.handovers].some((v) => typeof v !== "number")) {
          throw new Error("Stats invalid");
        }
        return result as PublicStats;
      })
      .then((liveStats) => {
        if (!controller.signal.aborted) setStats(liveStats);
      })
      .catch(() => {
        if (!controller.signal.aborted) setStatsUnavailable((prev) => prev || initialStats === null);
      });
    return () => controller.abort();
  }, [initialStats]);

  return (
    <>
      <HomeStage />
      <section className={home.hero} aria-labelledby="campus-hero-title" data-hero-scroll="true">
        <div className={home.heroSticky}>
          <div className={home.heroGlow} aria-hidden="true" data-hero-atmosphere="true" />
          <div className={home.heroParticles} aria-hidden="true" data-hero-particles="true" />
          <div className={home.heroCopy} data-hero-copy="true">
            <span className={home.heroEyebrow}>Campus lost &amp; found</span>
            <h1 id="campus-hero-title">Lost something?<br />Let&apos;s find it.</h1>
            <p>Your campus, connected. Report lost belongings, discover found items and reunite people with what matters.</p>
            <div className={home.heroButtons}>
              <Link className={home.heroAction} href="/report/lost">Report an item <ArrowRight size={16} /></Link>
              <Link className={home.heroSecondary} href="/browse">Explore the board <ArrowUpRight size={15} /></Link>
            </div>
          </div>
          <div className={home.scrollHint} data-hero-hint="true"><span className={home.scrollLine} /> Scroll to dive in <ArrowDown size={13} /></div>
        </div>
      </section>

      <section className={`${home.section} ${home.softBackdrop}`} id="how-it-works">
        <div className={styles.contentShell}>
          <div className={styles.sectionHeading}>
            <span className={styles.eyebrow}>How it works</span>
            <h2>From lost to found, with care.</h2>
            <p>Four simple steps bring reports together and make sure belongings return to the right person.</p>
          </div>
          <div className={home.howGrid}>
            {steps.map((step, index) => (
              <article className={home.howCard} key={step.title}>
                <span className={home.stepNumber}>0{index + 1}</span>
                <h3>{step.title}</h3>
                <p>{step.description}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className={home.section}>
        <div className={styles.contentShell}>
          <div className={home.sectionTopline}>
            <div className={`${styles.pageHeading} ${home.compactHeading}`}>
              <span className={styles.eyebrow}>Recently reported</span>
              <h2>Keep an eye out.</h2>
              <p>New reports from around campus, with personal details kept private.</p>
            </div>
            <Link className={styles.buttonQuiet} href="/browse">Browse all <ArrowUpRight size={14} /></Link>
          </div>
          {items.length ? (
            <div className={styles.grid}>
              {items.map((item) => <ItemCard item={item} key={item.id} />)}
            </div>
          ) : (
            <div className={styles.emptyState}>
              <div className={styles.emptyIconWrap} aria-hidden="true">
                <Search size={24} />
              </div>
              <h3>No reports yet</h3>
              <p>When someone reports a lost or found item, it will appear here with only the details approved for public viewing.</p>
            </div>
          )}
        </div>
      </section>

      <section className={`${home.section} ${home.softBackdrop}`}>
        <div className={styles.contentShell}>
          <div className={home.matchPanel}>
            <div className={home.matchVisual} aria-hidden="true">
              <span className={home.orbit} />
              <span className={home.matchCore}><Sparkles size={34} /></span>
              <span className={home.matchOrb}><Search size={22} /></span>
              <span className={home.matchOrb}><Compass size={21} /></span>
              <span className={home.matchOrb}><Check size={20} /></span>
            </div>
            <div className={home.matchCopy}>
              <span className={styles.eyebrow}>About matching</span>
              <h2>Small clues can bring things back together.</h2>
              <p>Reports are compared by item words, category, campus building and date proximity. A score helps staff prioritize review without exposing private facts.</p>
              <div className={styles.buttonRow}>
                <Link className={home.matchCta} href="/report/lost">Start a possible match <ArrowRight size={15} /></Link>
              </div>
              <div className={home.privacyStrip}>
                <ShieldCheck size={18} />
                <p>Matching uses public report descriptions. Private ownership details stay encrypted and excluded from search.</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className={home.section} id="privacy">
        <div className={styles.contentShell}>
          <div className={styles.sectionHeading}>
            <span className={styles.eyebrow}>Privacy</span>
            <h2>Hidden clues. Safer handovers.</h2>
            <p>Keep identifying details out of public view and guide every claim toward a supervised return.</p>
          </div>
          <div className={home.howGrid}>
            <article className={home.howCard}><span className={home.stepNumber}><LockKeyhole size={17} /></span><h3>Private by design</h3><p>Distinctive marks and claim answers are encrypted, stored separately and never added to public item data.</p></article>
            <article className={home.howCard}><span className={home.stepNumber}><ShieldCheck size={18} /></span><h3>Staff review</h3><p>Similarity helps prioritize review. Only authorized staff can see a verification score, and the expected answer is never sent back.</p></article>
            <article className={home.howCard}><span className={home.stepNumber}><Check size={18} /></span><h3>Supervised return</h3><p>Campus security confirms the one-time handover code and records the return, time and custody location.</p></article>
            <article className={home.howCard}><span className={home.stepNumber}><Sparkles size={18} /></span><h3>Ageing with care</h3><p>Retention queues ask for human review. Disposal needs two separate administrator approvals.</p></article>
          </div>
        </div>
      </section>

      <section className={home.section}>
        <div className={styles.contentShell}>
          <div className={styles.sectionHeading}>
            <span className={styles.eyebrow}>Campus in motion</span>
            <h2>Real reports. Real returns.</h2>
            <p>Live totals from the campus database. The board starts at zero until real reports are added.</p>
          </div>
          <div className={home.statGrid}>
            <div className={home.statTile}>
              <strong><CountUpNumber value={stats?.reported ?? 0} /></strong>
              <span>Items reported</span>
            </div>
            <div className={home.statTile}>
              <strong><CountUpNumber value={stats?.openFound ?? 0} /></strong>
              <span>Found items awaiting claims</span>
            </div>
            <div className={home.statTile}>
              <strong><CountUpNumber value={stats?.returned ?? 0} /></strong>
              <span>Items returned</span>
            </div>
          </div>
          <div className={home.centeredCta}>
            <p>
              {statsUnavailable
                ? "Live campus totals are temporarily unavailable."
                : `${(stats?.handovers ?? 0).toLocaleString()} supervised handovers completed to date.`}
            </p>
            <Link className={styles.buttonQuiet} href="/help?tab=privacy">How we protect your details <ArrowRight size={14} /></Link>
          </div>
        </div>
      </section>

      <section className={`${home.section} ${home.faqSection}`}>
        <div className={styles.contentShell}>
          <div className={styles.sectionHeading}>
            <span className={styles.eyebrow}>A few things to know</span>
            <h2>Questions, answered.</h2>
          </div>
          <div className={styles.faqList}>
            {faqs.map((faq) => (
              <details className={styles.faq} key={faq.question}>
                <summary>{faq.question}<ArrowDown size={15} /></summary>
                <p>{faq.answer}</p>
              </details>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
