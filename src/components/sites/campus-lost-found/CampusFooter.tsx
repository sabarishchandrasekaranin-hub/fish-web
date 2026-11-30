"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowRight, Fish, PackageCheck, Pause, Play, Search, ShieldCheck, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import type { PublicItem, SafeUser } from "@/lib/campus/types";
import { canAccessConsole } from "@/lib/campus/permissions";
import styles from "@/components/sites/peachweb/PeachFooter.module.css";

interface ReturnedTickerEntry {
  id: string;
  title: string;
  building: string;
  category: string;
}

const FALLBACK_RETURNED: readonly ReturnedTickerEntry[] = [
  { id: "fallback-1", title: "Olive Quilted Puffer Vest Size Medium", building: "North Cafeteria", category: "Clothing and Outerwear" },
  { id: "fallback-2", title: "Safety Goggles & Monogrammed Lab Coat", building: "Science Block", category: "Sports and Lab gear" },
  { id: "fallback-3", title: "Slate Gray Kanken Backpack with Enamel Pin", building: "Main Library", category: "Bags and Backpacks" },
  { id: "fallback-4", title: "Blue Aluminum Kindle Paperwhite E-Reader", building: "Student Center", category: "Electronics" },
  { id: "fallback-5", title: "Silver TI-84 Plus CE Graphing Calculator", building: "Engineering Wing", category: "Electronics" },
];

const groups = [
  {
    title: "DISCOVER",
    links: [
      ["Browse items", "/browse"],
      ["Recently reported", "/browse?sort=newest"],
      ["How it works", "/how-it-works"],
    ],
  },
  {
    title: "REPORT",
    links: [
      ["Report lost", "/report/lost"],
      ["Report found", "/report/found"],
      ["My claims", "/claims"],
    ],
  },
  {
    title: "CAMPUS",
    links: [
      ["About the service", "/about"],
      ["Privacy and safety", "/help?tab=privacy"],
      ["Help desk", "/help"],
    ],
  },
  {
    title: "ACCOUNT",
    links: [
      ["Sign in", "/sign-in"],
      ["Create account", "/create-account"],
      ["My dashboard", "/dashboard"],
    ],
  },
] as const;

export default function CampusFooter({ user }: { user?: SafeUser | null }) {
  const pathname = usePathname();
  const isHome = pathname === "/";
  const isConsoleUser = user ? canAccessConsole(user.role) : false;
  const [tickerItems, setTickerItems] = useState<readonly ReturnedTickerEntry[]>(FALLBACK_RETURNED);
  const [tickerPaused, setTickerPaused] = useState(false);

  useEffect(() => {
    if (!isHome) return;
    const controller = new AbortController();
    fetch("/api/items?status=collected&limit=8", { signal: controller.signal, cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<{ items?: PublicItem[] }>) : null))
      .then((payload) => {
        if (payload?.items && payload.items.length > 0) {
          setTickerItems(
            payload.items.map((item) => ({
              id: item.id,
              title: item.title,
              building: item.building || item.location,
              category: item.category,
            })),
          );
        }
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [isHome]);

  return (
    <footer className={`${styles.footer} ${!isHome ? styles.footerInnerCompact : ""}`}>
      {isHome && (
        <div className={styles.ocean} aria-hidden="true">
          <div className={styles.bubbles}>
            <i />
            <i />
            <i />
            <i />
            <i />
          </div>
        </div>
      )}

      {isHome ? (
        <div className={styles.cta}>
          <div className={styles.ctaCopy}>
            <span className={styles.kicker}>A LITTLE CLOSER TO FOUND</span>
            <h2>
              Every item
              <br />
              has an owner.
            </h2>
          </div>

          <section className={styles.tickerWrap} aria-label="Recently returned items">
            <div className={styles.tickerHeader}>
              <span className={styles.tickerBadge}>
                <Sparkles size={12} aria-hidden="true" /> Recently returned
              </span>
              <button
                type="button"
                className={styles.tickerToggle}
                aria-pressed={tickerPaused}
                onClick={() => setTickerPaused((prev) => !prev)}
              >
                {tickerPaused ? <Play size={12} aria-hidden="true" /> : <Pause size={12} aria-hidden="true" />}
                <span>{tickerPaused ? "Resume ticker" : "Pause ticker"}</span>
              </button>
            </div>
            <div className={styles.tickerViewport}>
              <div
                className={`campus-ticker-track ${styles.tickerTrack} ${tickerPaused ? styles.tickerPaused : ""}`}
              >
                {[...tickerItems, ...tickerItems].map((entry, idx) => {
                  const href = entry.id.startsWith("fallback-") ? "/browse?status=collected" : `/items/${entry.id}`;
                  return (
                    <Link
                      key={`${entry.id}-${idx}`}
                      href={href}
                      prefetch={false}
                      className={styles.tickerPill}
                      tabIndex={idx >= tickerItems.length ? -1 : undefined}
                    >
                      <span className={styles.tickerDot} aria-hidden="true" />
                      <strong>{entry.title}</strong>
                      <span>· {entry.building}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          </section>

          <div className={styles.actionCardsGrid}>
            <Link className={`${styles.actionCard} ${styles.actionCardGold}`} href="/report/lost" prefetch={false}>
              <span className={styles.actionCardBadge}><Search size={16} aria-hidden="true" /></span>
              <div>
                <strong>I lost something</strong>
                <span>File a lost report in under a minute</span>
              </div>
              <ArrowRight size={17} aria-hidden="true" />
            </Link>

            <Link className={styles.actionCard} href="/report/found" prefetch={false}>
              <span className={styles.actionCardBadge}><PackageCheck size={16} aria-hidden="true" /></span>
              <div>
                <strong>I found something</strong>
                <span>Log custody or desk handover safely</span>
              </div>
              <ArrowRight size={17} aria-hidden="true" />
            </Link>

            <Link className={styles.actionCard} href={isConsoleUser ? "/manage" : "/sign-in?next=/manage"} prefetch={false}>
              <span className={styles.actionCardBadge}><ShieldCheck size={16} aria-hidden="true" /></span>
              <div>
                <strong>I&apos;m staff</strong>
                <span>Open staff verification console</span>
              </div>
              <ArrowRight size={17} aria-hidden="true" />
            </Link>
          </div>
        </div>
      ) : null}

      <div className={styles.linksArea}>
        <div className={isHome ? styles.footerHomeNavWrap : styles.footerBodyGrid}>
          {!isHome && (
            <div className={styles.footerBrandCol}>
              <Link className={styles.footerBrandLink} href="/" prefetch={false}>
                <span className={styles.footerBrandMark} aria-hidden="true">
                  <Fish size={17} strokeWidth={2.3} />
                </span>
                <span>Fish Web</span>
              </Link>
              <p className={styles.footerBrandTagline}>
                Connecting lost belongings with their rightful owners.
              </p>
            </div>
          )}

          <nav className={styles.footerNavigation} aria-label="Footer navigation">
            {groups.map((group) => (
              <div className={styles.linkGroup} key={group.title}>
                <h3>{group.title}</h3>
                {group.links.map(([label, href]) => (
                  <Link href={href} key={label} prefetch={false}>
                    {label}
                  </Link>
                ))}
              </div>
            ))}
          </nav>
        </div>
      </div>

      <div className={styles.legalRow}>
        <span>Fish Web · Lost &amp; Found&nbsp; © &nbsp;2026</span>
        <div className={styles.legalLinks}>
          <Link href="/help?tab=privacy" prefetch={false}>Privacy &amp; safety</Link>
          <Link href="/how-it-works" prefetch={false}>Service guide</Link>
        </div>
      </div>
    </footer>
  );
}
