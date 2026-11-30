"use client";

import Link from "next/link";
import { CheckCircle2, Clock, FileCheck2, HelpCircle, PackageSearch, ShieldAlert, Sparkles, Tag, X } from "lucide-react";
import { useEffect, useId, useRef, useState, type MouseEvent, type ReactNode } from "react";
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
          <div style={{ display: "inline-flex", alignItems: "center", gap: 8, padding: "5px 12px", borderRadius: 999, background: "rgb(58 179 248 / 12%)", border: "1px solid rgb(58 179 248 / 26%)", color: "#bee6fc", fontSize: 11.5, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: 12 }}>
            {eyebrow}
          </div>
          <h1 style={{ margin: 0, fontSize: "clamp(28px, 4vw, 44px)", fontWeight: 680, letterSpacing: "-0.04em", lineHeight: 1.08, color: "var(--text-primary)" }}>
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
  reported: { bg: "rgb(58 179 248 / 14%)", color: "#bee6fc", label: "Reported" },
  listed: { bg: "rgb(58 179 248 / 16%)", color: "#3ab3f8", label: "Listed" },
  match_suggested: { bg: "rgb(138 111 215 / 20%)", color: "#c4b5fd", label: "Match suggested" },
  claim_submitted: { bg: "rgb(225 183 100 / 18%)", color: "#e1b764", label: "Claim submitted" },
  verifying: { bg: "rgb(225 183 100 / 20%)", color: "#f6d488", label: "Verifying" },
  under_review: { bg: "rgb(225 183 100 / 18%)", color: "#e1b764", label: "Under review" },
  verification_required: { bg: "rgb(248 133 141 / 18%)", color: "#f8858d", label: "More info needed" },
  submitted: { bg: "rgb(58 179 248 / 16%)", color: "#3ab3f8", label: "Submitted" },
  approved: { bg: "rgb(45 212 191 / 16%)", color: "#2dd4bf", label: "Approved" },
  ready_for_pickup: { bg: "rgb(45 212 191 / 20%)", color: "#5eead4", label: "Ready for pickup" },
  handover_scheduled: { bg: "rgb(45 212 191 / 20%)", color: "#5eead4", label: "Pickup scheduled" },
  collected: { bg: "rgb(45 212 191 / 24%)", color: "#2dd4bf", label: "Collected" },
  completed: { bg: "rgb(45 212 191 / 24%)", color: "#2dd4bf", label: "Completed" },
  returned: { bg: "rgb(45 212 191 / 24%)", color: "#2dd4bf", label: "Returned" },
  rejected: { bg: "rgb(248 133 141 / 18%)", color: "#f8858d", label: "Rejected" },
  expired: { bg: "rgb(159 176 208 / 16%)", color: "#9fb0d0", label: "Expired" },
  disposed: { bg: "rgb(159 176 208 / 14%)", color: "#9fb0d0", label: "Donated / Disposed" },
  open: { bg: "rgb(58 179 248 / 16%)", color: "#3ab3f8", label: "Open" },
  in_progress: { bg: "rgb(225 183 100 / 18%)", color: "#e1b764", label: "In progress" },
  resolved: { bg: "rgb(45 212 191 / 18%)", color: "#2dd4bf", label: "Resolved" },
  lost: { bg: "rgb(248 133 141 / 18%)", color: "#f8858d", label: "Lost" },
  found: { bg: "rgb(45 212 191 / 18%)", color: "#2dd4bf", label: "Found" },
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
            background: "var(--accent-azure)",
            color: "#060b1f",
            fontWeight: 680,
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
            background: "var(--accent-azure)",
            color: "#060b1f",
            fontWeight: 680,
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
  const titleId = useId();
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

  const isOutsideDialog = (clientX: number, clientY: number) => {
    const dialog = ref.current;
    if (!dialog) return false;
    const rect = dialog.getBoundingClientRect();
    return clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom;
  };

  return (
    <dialog
      ref={ref}
      className="campus-dialog"
      data-lenis-prevent
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onPointerDown={(event) => {
        pressedOutsideRef.current = isOutsideDialog(event.clientX, event.clientY);
      }}
      onPointerUp={(event) => {
        if (pressedOutsideRef.current && isOutsideDialog(event.clientX, event.clientY)) {
          onClose();
        }
        pressedOutsideRef.current = false;
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, padding: "18px 22px", borderBottom: "1px solid var(--border-subtle)" }}>
        <h2 id={titleId} style={{ margin: 0, fontSize: 18, fontWeight: 680, color: "var(--text-primary)" }}>
          {title}
        </h2>
        <button
          type="button"
          aria-label="Close dialog"
          onClick={onClose}
          style={{ display: "grid", placeItems: "center", width: 32, height: 32, borderRadius: 10, border: "1px solid var(--border-subtle)", background: "rgb(255 255 255 / 5%)", color: "var(--text-primary)", cursor: "pointer" }}
        >
          <X size={16} />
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
    <ol
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 155px), 1fr))",
        gap: 10,
        listStyle: "none",
        margin: 0,
        padding: 0,
      }}
    >
      {steps.map((label, idx) => {
        const done = idx <= currentIndex;
        const active = idx === currentIndex;
        return (
          <li
            key={label}
            style={{
              padding: "10px 12px",
              borderRadius: 12,
              background: active ? "rgb(58 179 248 / 16%)" : done ? "rgb(45 212 191 / 10%)" : "rgb(17 28 64 / 60%)",
              border: `1px solid ${active ? "rgb(58 179 248 / 45%)" : done ? "rgb(45 212 191 / 32%)" : "var(--border-subtle)"}`,
              color: done ? "var(--text-primary)" : "var(--text-muted)",
              fontSize: 12.5,
              fontWeight: active ? 680 : 540,
              display: "flex",
              alignItems: "center",
              gap: 8,
            }}
          >
            <FileCheck2 size={14} color={active ? "#3ab3f8" : done ? "#2dd4bf" : "#9fb0d0"} aria-hidden="true" />
            <span>{label}</span>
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
