"use client";

import Link, { type LinkProps } from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState, type AnchorHTMLAttributes, type MouseEvent, type ReactNode } from "react";

interface NavigationEventDetail {
  state: "start" | "done";
}

const NAV_EVENT = "campus:nav-progress";

export function notifyNavigationState(state: "start" | "done") {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<NavigationEventDetail>(NAV_EVENT, { detail: { state } }));
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return true;
  return (
    document.documentElement.dataset.reduceMotion === "true" ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/**
 * Slim top route progress indicator synced cleanly with navigation events and pathname changes.
 */
export function RouteProgressBar() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [phase, setPhase] = useState<"idle" | "loading" | "finishing">("idle");

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setPhase((current) => (current === "loading" ? "finishing" : current));
      window.setTimeout(() => setPhase("idle"), 190);
    }, 60);
    return () => window.clearTimeout(timer);
  }, [pathname, searchParams]);

  useEffect(() => {
    const onNav = (event: Event) => {
      const custom = event as CustomEvent<NavigationEventDetail>;
      if (custom.detail?.state === "start") {
        setPhase("loading");
      } else if (custom.detail?.state === "done") {
        setPhase("finishing");
        window.setTimeout(() => setPhase("idle"), 190);
      }
    };
    window.addEventListener(NAV_EVENT, onNav);
    return () => window.removeEventListener(NAV_EVENT, onNav);
  }, []);

  if (phase === "idle") return null;

  return (
    <div
      aria-hidden="true"
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        height: 3,
        zIndex: 1050,
        pointerEvents: "none",
        transformOrigin: "left center",
        background: "linear-gradient(90deg, #3ab3f8, #8a6fd7, #f8858d)",
        boxShadow: "0 0 12px rgb(58 179 248 / 55%)",
        transform: phase === "loading" ? "scaleX(0.72)" : "scaleX(1)",
        opacity: phase === "finishing" ? 0 : 1,
        transition: "transform 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease-out",
      }}
    />
  );
}

type TransitionLinkProps = LinkProps &
  Omit<AnchorHTMLAttributes<HTMLAnchorElement>, keyof LinkProps> & {
    children: ReactNode;
    morphElementSelector?: string;
    morphName?: string;
  };

/**
 * App-Router-aware Link that runs a 250ms View Transition cross-fade & shared-element photo morph
 * while honoring `prefers-reduced-motion` and cleaning up temporary `view-transition-name` tokens.
 */
export function TransitionLink({
  href,
  onClick,
  children,
  morphName,
  ...rest
}: TransitionLinkProps) {
  const router = useRouter();
  const pathname = usePathname();

  const handleClick = useCallback(
    (event: MouseEvent<HTMLAnchorElement>) => {
      onClick?.(event);
      if (event.defaultPrevented) return;
      if (
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey ||
        event.button !== 0
      ) {
        return;
      }

      const targetHref = typeof href === "string" ? href : href.pathname ?? "";
      if (!targetHref || targetHref.startsWith("http") || targetHref.startsWith("#")) return;
      if (targetHref === pathname) return;

      notifyNavigationState("start");

      const docWithVt = document as Document & {
        startViewTransition?: (callback: () => void | Promise<void>) => { finished: Promise<void> };
      };

      if (prefersReducedMotion() || typeof docWithVt.startViewTransition !== "function") {
        return;
      }

      event.preventDefault();
      const anchor = event.currentTarget;
      const morphImg = anchor.closest("article")?.querySelector<HTMLElement>("[data-morph-target]");
      if (morphImg && morphName) {
        morphImg.style.viewTransitionName = morphName;
      }

      const transition = docWithVt.startViewTransition(() => {
        router.push(targetHref);
      });

      void transition.finished.finally(() => {
        if (morphImg) {
          morphImg.style.viewTransitionName = "";
        }
      });
    },
    [href, morphName, onClick, pathname, router],
  );

  return (
    <Link href={href} onClick={handleClick} {...rest}>
      {children}
    </Link>
  );
}
