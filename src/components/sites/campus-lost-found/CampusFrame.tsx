"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ArrowRight, Fish, Menu, Pause, Play, Search, ShieldCheck, UserRound, X } from "lucide-react";
import { canAccessConsole, ROLE_ACCENTS, ROLE_LABELS } from "@/lib/campus/permissions";
import type { SafeUser } from "@/lib/campus/types";
import { ToastProvider } from "@/components/ui/ToastProvider";
import { RouteProgressBar } from "@/components/sites/campus-lost-found/TransitionLink";
import CampusFooter from "@/components/sites/campus-lost-found/CampusFooter";
import styles from "@/components/sites/campus-lost-found/Campus.module.css";

const CommandPalette = dynamic(
  () => import("@/components/sites/campus-lost-found/CommandPalette").then((m) => m.CommandPalette),
  { ssr: false },
);
const CampusIntro = dynamic(
  () => import("@/components/sites/campus-lost-found/CampusIntro"),
  { ssr: false },
);

const primaryLinks = [
  ["Home", "/"],
  ["Browse items", "/browse"],
  ["Report lost", "/report/lost"],
  ["Report found", "/report/found"],
  ["My claims", "/dashboard"],
  ["About", "/how-it-works"],
] as const;

interface MeResponse { user: SafeUser | null }

export default function CampusFrame({ children }: Readonly<{ children: React.ReactNode }>) {
  const pathname = usePathname();
  const router = useRouter();
  const isHome = pathname === "/";
  const [user, setUser] = useState<SafeUser | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [introVisible, setIntroVisible] = useState(pathname === "/");
  const [reduceMotion, setReduceMotion] = useState(false);
  const [paletteMode, setPaletteMode] = useState<"palette" | "shortcuts" | null>(null);
  const finishIntro = useCallback(() => setIntroVisible(false), []);
  const closePalette = useCallback(() => setPaletteMode(null), []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteMode((prev) => (prev === "palette" ? null : "palette"));
        return;
      }
      if (event.key === "?" && !event.metaKey && !event.ctrlKey) {
        const tag = (event.target as HTMLElement | null)?.tagName ?? "";
        if (!["INPUT", "TEXTAREA", "SELECT"].includes(tag)) {
          event.preventDefault();
          setPaletteMode((prev) => (prev === "shortcuts" ? null : "shortcuts"));
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    let saved = false;
    try {
      saved = localStorage.getItem("campus_reduce_motion") === "true";
    } catch {
      saved = false;
    }
    if (!saved) return;
    document.documentElement.dataset.reduceMotion = "true";
    const t = window.setTimeout(() => setReduceMotion(true), 0);
    return () => window.clearTimeout(t);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/auth/me", { signal: controller.signal, cache: "no-store" })
      .then((response) => response.json() as Promise<MeResponse>)
      .then((result) => setUser(result.user))
      .catch(() => undefined);
    return () => controller.abort();
  }, [pathname]);

  function toggleReduceMotion() {
    setReduceMotion((prev) => {
      const next = !prev;
      if (next) document.documentElement.dataset.reduceMotion = "true";
      else delete document.documentElement.dataset.reduceMotion;
      try {
        localStorage.setItem("campus_reduce_motion", String(next));
      } catch {
        // Storage unavailable
      }
      return next;
    });
  }

  async function signOut() {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    setUser(null);
    setMenuOpen(false);
    router.push("/");
  }

  const showManage = user ? canAccessConsole(user.role) : false;
  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

  return (
    <ToastProvider>
      <div className={styles.site}>
        <Suspense fallback={null}>
          <RouteProgressBar />
        </Suspense>

        {!isHome && (
          <div className="campus-inner-bg" aria-hidden="true">
            <div className="campus-inner-rays" />
            <div className="campus-inner-bubbles">
              <span />
              <span />
              <span />
              <span />
              <span />
            </div>
          </div>
        )}

        <header className={styles.header}>
          <Link className={styles.brand} href="/" aria-label="Campus Lost & Found home">
            <span className={styles.brandMark}><Fish size={18} strokeWidth={2.3} aria-hidden="true" /></span>
            <span>Campus Lost &amp; Found</span>
          </Link>

          <nav className={styles.desktopNav} aria-label="Main navigation">
            {primaryLinks.map(([label, href]) => (
              <Link
                className={`${styles.navLink} ${isActive(href) ? styles.activeNav : ""}`}
                href={href}
                key={href}
                prefetch={false}
                onClick={() => setMenuOpen(false)}
              >
                {label}
              </Link>
            ))}
            {showManage && (
              <Link
                className={`${styles.navLink} ${isActive("/manage") ? styles.activeNav : ""}`}
                href="/manage"
                prefetch={false}
                onClick={() => setMenuOpen(false)}
              >
                <ShieldCheck size={13} /> Manage
              </Link>
            )}
          </nav>

          <div className={styles.headerActions}>
            {user ? (
              <>
                <Link className={styles.headerButton} href="/dashboard" prefetch={false}>
                  <UserRound size={15} /> {user.name.split(" ")[0]}
                </Link>
                <button className={styles.headerPrimary} onClick={signOut} type="button">Sign out</button>
              </>
            ) : (
              <>
                <Link className={styles.headerButton} href="/sign-in" prefetch={false}>Sign in</Link>
                <Link className={styles.headerPrimary} href="/signup" prefetch={false}>Join campus <ArrowRight size={14} /></Link>
              </>
            )}

            <button
              className={styles.menuToggle}
              aria-label={menuOpen ? "Close navigation" : "Open navigation"}
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((current) => !current)}
              type="button"
            >
              {menuOpen ? <X size={18} /> : <Menu size={19} />}
            </button>
          </div>
        </header>

        <nav className={`${styles.mobileNav} ${menuOpen ? styles.mobileNavOpen : ""}`} aria-label="Mobile navigation" aria-hidden={!menuOpen} data-lenis-prevent>
          {primaryLinks.map(([label, href]) => (
            <Link href={href} key={href} prefetch={false} onClick={() => setMenuOpen(false)}>
              {label}
            </Link>
          ))}
          {user && (
            <Link href="/dashboard" prefetch={false} onClick={() => setMenuOpen(false)}>
              My Dashboard
            </Link>
          )}
          {showManage && user && (
            <Link href="/manage" prefetch={false} onClick={() => setMenuOpen(false)}>
              Management Console{" "}
              <span
                style={{
                  display: "inline-flex",
                  padding: "2px 8px",
                  borderRadius: 999,
                  fontSize: 11,
                  fontWeight: 650,
                  color: (ROLE_ACCENTS[user.role] ?? ROLE_ACCENTS.student).color,
                  background: (ROLE_ACCENTS[user.role] ?? ROLE_ACCENTS.student).tint,
                }}
              >
                {ROLE_LABELS[user.role] ?? user.role}
              </span>
            </Link>
          )}
          <div className={styles.mobileActions}>
            <button
              type="button"
              className={styles.buttonSecondary}
              onClick={() => {
                setMenuOpen(false);
                setPaletteMode("palette");
              }}
            >
              <Search size={14} aria-hidden="true" /> Quick Search (⌘K)
            </button>
            <button
              type="button"
              className={styles.buttonSecondary}
              onClick={toggleReduceMotion}
              aria-pressed={reduceMotion}
            >
              {reduceMotion ? <Play size={14} aria-hidden="true" /> : <Pause size={14} aria-hidden="true" />}
              {reduceMotion ? "Motion: Off" : "Motion: On"}
            </button>
            {user ? (
              <button className={styles.buttonSecondary} onClick={signOut} type="button">Sign out</button>
            ) : (
              <>
                <Link className={styles.buttonSecondary} href="/sign-in" prefetch={false} onClick={() => setMenuOpen(false)}>Sign in</Link>
                <Link className={styles.button} href="/signup" prefetch={false} onClick={() => setMenuOpen(false)}>Join campus</Link>
              </>
            )}
          </div>
        </nav>

        <main className={styles.main} style={isHome ? undefined : { position: "relative", zIndex: 3 }}>
          {children}
        </main>

        <div className={styles.footerWrap} style={{ position: "relative", zIndex: 3 }}>
          <CampusFooter user={user} />
        </div>

        {paletteMode && <CommandPalette user={user} initialMode={paletteMode} onClose={closePalette} />}
        {introVisible && isHome && <CampusIntro onComplete={finishIntro} />}
      </div>
    </ToastProvider>
  );
}
