"use client";

import Link from "next/link";
import { CheckCircle2, Clock, FileCheck2, HelpCircle, PackageSearch, ShieldAlert, Sparkles, Tag, X } from "lucide-react";
import { useEffect, useId, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { getCategoryMeta } from "@/lib/campus/categories";
import { ROLE_ACCENTS, ROLE_LABELS } from "@/lib/campus/permissions";
import type { UserRole } from "@/lib/campus/types";

export function PageHeader({
  breadcrumbs,
  eyebrow,
  title,
  subtitle,
  actions,
}: {
  breadcrumbs: Array<{ label: string; href?: string }>;
  eyebrow: ReactNode;
  title: string;
  subtitle: string;
  actions?: ReactNode;
}) {
  return (
    <header style={{ marginBottom: 28 }}>
      <nav aria-label="Breadcrumb" style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", fontSize: 12.5, color: "var(--text-muted)", marginBottom: 14 }}>
        {breadcrumbs.map((crumb, idx) => (
          <span key={crumb.label} style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            {idx > 0 && <span aria-hidden="true">/</span>}
            {crumb.href ? (
              <Link href={crumb.href} style={{ color: "var(--accent-azure)" }}>
                {crumb.label}
              </Link>
            ) : (
              <span aria-current="page" style={{ color: "var(--text-primary)" }}>{crumb.label}</span>
            )}
          </span>
        ))}
      </nav>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "flex-end", gap: 18 }}>
        <div style={{ maxWidth: 720 }}>
          <div style={{ display: "inline-flex", alignItems: "center", gap: 8, padding: "5px 12px", borderRadius: 999, background: "rgb(245 192 74 / 15%)", border: "1px solid rgb(245 192 74 / 36%)", color: "#ffe08a", fontSize: 11.5, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: 12 }}>
            {eyebrow}
          </div>
          <h1 style={{ margin: 0, fontSize: "clamp(30px, 4.2vw, 48px)", fontWeight: 700, letterSpacing: "-0.04em", lineHeight: 1.06, color: "var(--text-primary)" }}>
            {title}
          </h1>
          <p style={{ margin: "12px 0 0", fontSize: 15.5, lineHeight: 1.65, color: "var(--text-muted)" }}>{subtitle}</p>
        </div>
        {actions && <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>{actions}</div>}
      </div>
    </header>
  );
}

const STATUS_STYLE: Record<string, { bg: string; color: string; label: string }> = {
  reported: { bg: "rgb(58 179 248 / 20%)", color: "#7dd3fc", label: "Reported" },
  listed: { bg: "rgb(58 179 248 / 20%)", color: "#7dd3fc", label: "Listed" },
  match_suggested: { bg: "rgb(138 111 215 / 26%)", color: "#d8b4fe", label: "Matched" },
  claim_submitted: { bg: "rgb(245 192 74 / 22%)", color: "#ffe08a", label: "Verifying" },
  verifying: { bg: "rgb(245 192 74 / 22%)", color: "#ffe08a", label: "Verifying" },
  under_review: { bg: "rgb(245 192 74 / 22%)", color: "#ffe08a", label: "Verifying" },
  verification_required: { bg: "rgb(244 63 94 / 22%)", color: "#fda4af", label: "More info needed" },
  submitted: { bg: "rgb(58 179 248 / 20%)", color: "#7dd3fc", label: "Submitted" },
  approved: { bg: "rgb(45 212 191 / 20%)", color: "#5eead4", label: "Approved" },
  ready_for_pickup: { bg: "rgb(45 212 191 / 22%)", color: "#5eead4", label: "Ready for pickup" },
  handover_scheduled: { bg: "rgb(45 212 191 / 22%)", color: "#5eead4", label: "Ready" },
  collected: { bg: "rgb(34 197 94 / 22%)", color: "#86efac", label: "Collected" },
  completed: { bg: "rgb(34 197 94 / 22%)", color: "#86efac", label: "Collected" },
  returned: { bg: "rgb(34 197 94 / 22%)", color: "#86efac", label: "Collected" },
  rejected: { bg: "rgb(244 63 94 / 22%)", color: "#fda4af", label: "Rejected" },
  expired: { bg: "rgb(169 184 217 / 18%)", color: "#cbd5e1", label: "Expired" },
  disposed: { bg: "rgb(169 184 217 / 18%)", color: "#cbd5e1", label: "Donated / Disposed" },
  open: { bg: "rgb(58 179 248 / 20%)", color: "#7dd3fc", label: "Open" },
  in_progress: { bg: "rgb(245 192 74 / 22%)", color: "#ffe08a", label: "In progress" },
  resolved: { bg: "rgb(34 197 94 / 22%)", color: "#86efac", label: "Resolved" },
  lost: { bg: "rgb(251 146 60 / 22%)", color: "#fdba74", label: "Lost" },
  found: { bg: "rgb(58 179 248 / 20%)", color: "#7dd3fc", label: "Found" },
};

export function StatusChip({ status }: { status: string }) {
  const style = STATUS_STYLE[status] ?? { bg: "rgb(255 255 255 / 10%)", color: "#eaf1ff", label: status.replaceAll("_", " ") };
  const Icon = ["collected", "completed", "approved", "resolved", "returned", "ready_for_pickup"].includes(status)
    ? CheckCircle2
    : ["rejected", "verification_required"].includes(status)
      ? ShieldAlert
      : ["match_suggested"].includes(status)
        ? Sparkles
        : Clock;
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        padding: "4px 10px",
        borderRadius: 999,
        fontSize: 11.5,
        fontWeight: 650,
        background: style.bg,
        color: style.color,
        border: `1px solid ${style.color}40`,
        whiteSpace: "nowrap",
      }}
    >
      <Icon size={12.5} aria-hidden="true" />
      <span>{style.label}</span>
    </span>
  );
}

export function RoleBadge({ role }: { role: UserRole }) {
  const accent = ROLE_ACCENTS[role] ?? ROLE_ACCENTS.student;
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        padding: "3px 10px",
        borderRadius: 999,
        fontSize: 11.5,
        fontWeight: 650,
        color: accent.color,
        background: accent.tint,
        border: `1px solid ${accent.color}44`,
      }}
    >
      {ROLE_LABELS[role] ?? role}
    </span>
  );
}

export function CategoryBadge({ category }: { category: string }) {
  const meta = getCategoryMeta(category);
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        padding: "3px 9px",
        borderRadius: 999,
        fontSize: 11.5,
        fontWeight: 600,
        color: meta.color,
        background: `${meta.color}1e`,
        border: `1px solid ${meta.color}3b`,
      }}
    >
      <Tag size={11.5} aria-hidden="true" />
      <span>{category}</span>
    </span>
  );
}

/**
 * Glass spotlight surface with optional subtle desktop tilt using CSS custom properties (no forced layout reads).
 */
export function SpotlightCard({
  children,
  className = "",
  style,
}: {
  children: ReactNode;
  className?: string;
  style?: React.CSSProperties;
}) {
  const handleMove = (event: MouseEvent<HTMLDivElement>) => {
    const el = event.currentTarget;
    const rect = el.getBoundingClientRect();
    el.style.setProperty("--mx", `${Math.round(event.clientX - rect.left)}px`);
    el.style.setProperty("--my", `${Math.round(event.clientY - rect.top)}px`);
  };

  return (
    <div
      className={`campus-spotlight ${className}`}
      style={style}
      onMouseMove={handleMove}
    >
      {children}
    </div>
  );
}

export function CountUpNumber({ value, suffix = "" }: { value: number; suffix?: string }) {
  const [display, setDisplay] = useState(value);
  const elRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = elRef.current;
    if (!el) return;
    if (
      document.documentElement.dataset.reduceMotion === "true" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }

    let rafId = 0;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries[0]?.isIntersecting) return;
        observer.disconnect();
        const start = performance.now();
        const duration = 560;
        const step = (now: number) => {
          const t = Math.min(1, (now - start) / duration);
          const eased = 1 - Math.pow(1 - t, 3);
          setDisplay(Math.round(value * eased));
          if (t < 1) rafId = requestAnimationFrame(step);
        };
        rafId = requestAnimationFrame(step);
      },
      { threshold: 0.2 },
    );
    observer.observe(el);
    return () => {
      observer.disconnect();
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [value]);

  const effectiveDisplay = display === 0 && value > 0 ? value : display;
  return (
    <span ref={elRef}>
      {effectiveDisplay.toLocaleString()}
      {suffix}
    </span>
  );
}

export function SkeletonCard() {
  return (
    <div style={{ padding: 16, borderRadius: 20, border: "1px solid var(--border-subtle)", background: "var(--surface-card)" }}>
      <div className="campus-skeleton" style={{ height: 170, marginBottom: 14 }} />
      <div className="campus-skeleton" style={{ height: 18, width: "68%", marginBottom: 10 }} />
      <div className="campus-skeleton" style={{ height: 14, width: "92%", marginBottom: 8 }} />
      <div className="campus-skeleton" style={{ height: 14, width: "45%" }} />
    </div>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  actionHref,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  actionHref?: string;
  onAction?: () => void;
}) {
  return (
    <div
      style={{
        display: "grid",
        placeItems: "center",
        textAlign: "center",
        padding: "46px 24px",
        borderRadius: 22,
        border: "1px solid var(--border-subtle)",
        background: "linear-gradient(180deg, rgb(17 28 64 / 65%), rgb(12 20 48 / 85%))",
      }}
    >
      <div style={{ display: "grid", placeItems: "center", width: 52, height: 52, borderRadius: 16, background: "rgb(58 179 248 / 14%)", color: "var(--accent-azure)", marginBottom: 14 }}>
        <PackageSearch size={24} aria-hidden="true" />
      </div>
      <h3 style={{ margin: 0, fontSize: 19, fontWeight: 650, color: "var(--text-primary)" }}>{title}</h3>
      <p style={{ margin: "8px 0 18px", maxWidth: "46ch", fontSize: 14, color: "var(--text-muted)", lineHeight: 1.6 }}>{description}</p>
      {actionLabel && actionHref && (
        <Link
          href={actionHref}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 8,
            padding: "10px 18px",
            borderRadius: 999,
            background: "var(--gold-gradient)",
            color: "#1a1204",
            fontWeight: 700,
            fontSize: 13.5,
          }}
        >
          {actionLabel}
        </Link>
      )}
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 8,
            padding: "10px 18px",
            borderRadius: 999,
            background: "var(--gold-gradient)",
            color: "#1a1204",
            fontWeight: 700,
            fontSize: 13.5,
            border: 0,
            cursor: "pointer",
          }}
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

/**
 * Native modal dialog using `.showModal()` with clean backdrop dismissal and `data-lenis-prevent` scroll isolation.
 */
export function DialogModal({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  const pressedOutsideRef = useRef(false);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const isOutsideDialogBounds = (event: PointerEvent<HTMLDialogElement>, dialog: HTMLDialogElement) => {
    const rect = dialog.getBoundingClientRect();
    return (
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom
    );
  };

  return (
    <dialog
      ref={ref}
      className="campus-dialog"
      data-lenis-prevent
      aria-labelledby={headingId}
      {...({ closedby: "any" } as Record<string, string>)}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClose={() => {
        if (open) onClose();
      }}
      onPointerDown={(event) => {
        const dialog = ref.current;
        if (!dialog || "closedBy" in HTMLDialogElement.prototype) {
          pressedOutsideRef.current = false;
          return;
        }
        pressedOutsideRef.current = isOutsideDialogBounds(event, dialog);
      }}
      onPointerUp={(event) => {
        const dialog = ref.current;
        if (pressedOutsideRef.current && dialog && isOutsideDialogBounds(event, dialog)) {
          onClose();
        }
        pressedOutsideRef.current = false;
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, padding: "18px 22px", borderBottom: "1px solid var(--border-subtle)" }}>
        <h2 id={headingId} style={{ margin: 0, fontSize: 18, fontWeight: 680, color: "var(--text-primary)" }}>
          {title}
        </h2>
        <button
          type="button"
          aria-label="Close dialog"
          onClick={onClose}
          style={{ display: "grid", placeItems: "center", minWidth: 36, minHeight: 36, borderRadius: 10, border: "1px solid var(--border-subtle)", background: "rgb(255 255 255 / 5%)", color: "var(--text-primary)", cursor: "pointer" }}
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>
      <div data-lenis-prevent className="campus-dialog-body">
        {children}
      </div>
    </dialog>
  );
}

export function WorkflowStepper({
  steps,
  currentIndex,
}: {
  steps: readonly string[];
  currentIndex: number;
}) {
  return (
    <ol className="campus-workflow-stepper">
      {steps.map((label, idx) => {
        const done = idx < currentIndex;
        const active = idx === currentIndex;
        return (
          <li
            key={label}
            style={{
              padding: "10px 12px",
              borderRadius: 14,
              background: active
                ? "linear-gradient(135deg, rgb(255 224 138 / 22%), rgb(245 192 74 / 14%))"
                : done
                  ? "rgb(45 212 191 / 12%)"
                  : "rgb(10 31 77 / 65%)",
              border: `1px solid ${active ? "rgb(245 192 74 / 52%)" : done ? "rgb(45 212 191 / 36%)" : "var(--border-subtle)"}`,
              color: active || done ? "var(--text-primary)" : "var(--text-muted)",
              fontSize: 12,
              fontWeight: active ? 700 : 540,
              display: "flex",
              alignItems: "center",
              gap: 8,
              minWidth: 0,
              transition: "border-color 220ms ease, background 220ms ease",
            }}
          >
            <FileCheck2 size={14} color={active ? "#f5c04a" : done ? "#5eead4" : "#a9b8d9"} aria-hidden="true" style={{ flexShrink: 0 }} />
            <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{label}</span>
          </li>
        );
      })}
    </ol>
  );
}

export function HighlightMatch({ text, query }: { text: string; query: string }) {
  const clean = query.trim();
  if (!clean) return <>{text}</>;
  const escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const parts = text.split(new RegExp(`(${escaped})`, "gi"));
  return (
    <>
      {parts.map((part, idx) =>
        part.toLowerCase() === clean.toLowerCase() ? (
          <mark className="campus-highlight" key={idx}>
            {part}
          </mark>
        ) : (
          <span key={idx}>{part}</span>
        ),
      )}
    </>
  );
}

export function HelpTriggerLink() {
  return (
    <Link
      href="/help"
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        fontSize: 12.5,
        color: "var(--accent-azure)",
      }}
    >
      <HelpCircle size={14} aria-hidden="true" /> Need help?
    </Link>
  );
}
