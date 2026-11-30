"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { ArrowRight, Compass, FileSearch, HelpCircle, Home, MapPin, PackagePlus, Search, ShieldCheck, UserCheck } from "lucide-react";
import { canAccessConsole } from "@/lib/campus/permissions";
import type { SafeUser } from "@/lib/campus/types";
import { DialogModal } from "@/components/ui/CampusUI";

interface CommandAction {
  label: string;
  hint: string;
  href: string;
  icon: typeof Home;
}

export function CommandPalette({
  user,
  initialMode,
  onClose,
}: {
  user: SafeUser | null;
  initialMode: "palette" | "shortcuts";
  onClose: () => void;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const paletteOpen = initialMode === "palette";
  const shortcutsOpen = initialMode === "shortcuts";

  const actions = useMemo<CommandAction[]>(() => {
    const base: CommandAction[] = [
      { label: "Home overview", hint: "/", href: "/", icon: Home },
      { label: "Browse lost & found items", hint: "/browse", href: "/browse", icon: FileSearch },
      { label: "Interactive campus hotspot map", hint: "/map", href: "/map", icon: MapPin },
      { label: "Report a lost item", hint: "/report/lost", href: "/report/lost", icon: PackagePlus },
      { label: "Report a found item", hint: "/report/found", href: "/report/found", icon: PackagePlus },
      { label: "Track reference code (LF-2026-...)", hint: "/track", href: "/track", icon: Compass },
      { label: "My Dashboard & pickup QR pass", hint: "/dashboard", href: "/dashboard", icon: UserCheck },
      { label: "How it works & governance rules", hint: "/how-it-works", href: "/how-it-works", icon: HelpCircle },
      { label: "Help desk, FAQ & DPDP privacy", hint: "/help", href: "/help", icon: HelpCircle },
    ];
    if (user && canAccessConsole(user.role)) {
      base.push({ label: "Staff & Admin Management Console", hint: "/manage", href: "/manage", icon: ShieldCheck });
    }
    return base;
  }, [user]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions;
    return actions.filter((a) => a.label.toLowerCase().includes(q) || a.hint.toLowerCase().includes(q));
  }, [actions, query]);

  return (
    <>
      <DialogModal open={paletteOpen} title="Quick Command Palette" onClose={onClose}>
        <div style={{ display: "grid", gap: 14 }}>
          <div style={{ position: "relative" }}>
            <Search size={16} style={{ position: "absolute", left: 14, top: 13, color: "var(--text-muted)" }} aria-hidden="true" />
            <input
              type="search"
              autoFocus
              aria-label="Filter campus routes and actions"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Jump to browse, campus map, track reference, or report..."
              style={{
                width: "100%",
                padding: "10px 14px 10px 40px",
                borderRadius: 12,
                background: "var(--bg-deep)",
                border: "1px solid var(--border-subtle)",
                color: "var(--text-primary)",
                fontSize: 14,
              }}
            />
          </div>
          <div style={{ display: "grid", gap: 6 }}>
            {filtered.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.href}
                  type="button"
                  onClick={() => {
                    onClose();
                    setQuery("");
                    router.push(item.href);
                  }}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 12,
                    padding: "11px 14px",
                    borderRadius: 12,
                    border: "1px solid var(--border-subtle)",
                    background: "rgb(15 45 107 / 78%)",
                    color: "var(--text-primary)",
                    cursor: "pointer",
                    textAlign: "left",
                  }}
                >
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 10, fontSize: 14, fontWeight: 560 }}>
                    <Icon size={16} color="#ffe08a" aria-hidden="true" />
                    {item.label}
                  </span>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, color: "var(--text-muted)" }}>
                    {item.hint}
                    <ArrowRight size={13} aria-hidden="true" />
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </DialogModal>

      <DialogModal open={shortcutsOpen} title="Keyboard Shortcuts" onClose={onClose}>
        <div style={{ display: "grid", gap: 12, fontSize: 14, color: "var(--text-muted)" }}>
          {[
            ["Cmd / Ctrl + K", "Open Quick Command Palette"],
            ["?", "Toggle this Keyboard Shortcuts reference"],
            ["Esc", "Close active modal, drawer, or palette"],
            ["Tab / Shift + Tab", "Move keyboard focus cleanly between controls"],
          ].map(([keys, desc]) => (
            <div key={keys} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 14px", borderRadius: 12, background: "var(--bg-deep)", border: "1px solid var(--border-subtle)" }}>
              <span style={{ color: "var(--text-primary)" }}>{desc}</span>
              <kbd style={{ padding: "4px 9px", borderRadius: 8, background: "var(--surface-raised)", border: "1px solid rgb(245 192 74 / 32%)", color: "#ffe08a", fontSize: 12, fontWeight: 650 }}>
                {keys}
              </kbd>
            </div>
          ))}
        </div>
      </DialogModal>
    </>
  );
}
