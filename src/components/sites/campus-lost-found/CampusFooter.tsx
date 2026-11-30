"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowRight, ArrowUpRight, Fish } from "lucide-react";
import type { SafeUser } from "@/lib/campus/types";
import { canAccessConsole } from "@/lib/campus/permissions";
import styles from "@/components/sites/peachweb/PeachFooter.module.css";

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
      ["Admin access", "/admin"],
    ],
  },
] as const;

export default function CampusFooter({ user }: { user?: SafeUser | null }) {
  const pathname = usePathname();
  const isHome = pathname === "/";
  const isConsoleUser = user ? canAccessConsole(user.role) : false;

  return (
    <footer className={`${styles.footer} ${!isHome ? styles.footerInnerCompact : ""}`}>
      {isHome && (
        <div className={styles.ocean} aria-hidden="true">
          <div className={styles.waterLight} />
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
              Lost something?
              <br />
              Let&apos;s find it.
            </h2>
          </div>
          <div className={styles.ctaActions}>
            <Link href="/browse" prefetch={false}>
              Explore the board <ArrowUpRight size={16} />
            </Link>
            <Link className={styles.primaryButton} href="/report/lost" prefetch={false}>
              Report an item <ArrowRight size={17} />
            </Link>
          </div>
        </div>
      ) : null}

      <div className={styles.linksArea}>
        <div className={styles.footerBodyGrid}>
          <div className={styles.footerBrandCol}>
            <Link className={styles.footerBrandLink} href="/" prefetch={false}>
              <span className={styles.footerBrandMark} aria-hidden="true">
                <Fish size={17} strokeWidth={2.3} />
              </span>
              <span>Fish Web</span>
            </Link>
            <p className={styles.footerBrandTagline}>
              Lost &amp; Found Management System — connecting lost belongings with their rightful owners.
            </p>
          </div>

          <nav className={styles.footerNavigation} aria-label="Footer navigation">
            {groups.map((group) => (
              <div className={styles.linkGroup} key={group.title}>
                <h3>{group.title}</h3>
                {group.links.map(([label, href]) => (
                  <Link href={href === "/admin" && isConsoleUser ? "/manage" : href} key={label} prefetch={false}>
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
