"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowRight, Eye, EyeOff, Fish, KeyRound, LockKeyhole, ShieldCheck } from "lucide-react";
import { canAccessConsole, normalizeRole } from "@/lib/campus/permissions";
import { DPDP_NOTICE_VERSION } from "@/lib/campus/types";
import { useToast } from "@/components/ui/ToastProvider";
import { PageHeader, SpotlightCard } from "@/components/ui/CampusUI";
import styles from "@/components/sites/campus-lost-found/Campus.module.css";

interface AuthResponse {
  user?: { role: string; name: string };
  requires2FA?: boolean;
  error?: string;
}

function passwordStrength(pw: string): { label: string; score: number; color: string } {
  let score = 0;
  if (pw.length >= 10) score += 1;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score += 1;
  if (/[0-9]/.test(pw)) score += 1;
  if (/[^A-Za-z0-9]/.test(pw)) score += 1;
  if (score <= 1) return { label: "Weak — use 10+ chars & number", score, color: "#f8858d" };
  if (score <= 2) return { label: "Fair — add mixed case or symbol", score, color: "#e1b764" };
  if (score === 3) return { label: "Good campus password", score, color: "#3ab3f8" };
  return { label: "Strong passphrase", score, color: "#2dd4bf" };
}

export default function AuthForm({ mode }: { mode: "sign-in" | "signup" | "create-account" }) {
  const router = useRouter();
  const { pushToast } = useToast();
  const isRegister = mode !== "sign-in";
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [password, setPassword] = useState("");
  const [requires2FA, setRequires2FA] = useState(false);
  const [totpCode, setTotpCode] = useState("");
  const [isMinor, setIsMinor] = useState(false);

  const strength = passwordStrength(password);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();

    if (isRegister && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError("Enter a valid campus email address.");
      return;
    }

    const payload: Record<string, unknown> = { email, password };
    if (isRegister) {
      payload.name = String(form.get("name") ?? "").trim();
      payload.department = String(form.get("department") ?? "").trim();
      payload.consentAccepted = form.get("consentAccepted") === "on";
      payload.isMinor = isMinor;
      payload.guardianEmail = isMinor ? String(form.get("guardianEmail") ?? "").trim() : "";
    } else if (requires2FA) {
      payload.totpCode = totpCode;
    }

    setError("");
    setPending(true);
    try {
      const response = await fetch(`/api/auth/${isRegister ? "register" : "login"}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = (await response.json()) as AuthResponse;
      if (!response.ok) throw new Error(result.error ?? "Authentication could not be completed.");
      if (result.requires2FA) {
        setRequires2FA(true);
        setPending(false);
        return;
      }

      const role = normalizeRole(result.user?.role);
      const next = new URLSearchParams(window.location.search).get("next");
      const safeNext = next?.startsWith("/") && !next.startsWith("//") ? next : canAccessConsole(role) ? "/manage" : "/dashboard";
      pushToast(isRegister ? "Campus account ready" : "Signed in", `Welcome, ${result.user?.name ?? "member"}`, "success");
      router.replace(safeNext);
      router.refresh();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Authentication failed.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className={styles.pageSurface}>
      <div className={styles.contentShell}>
        <PageHeader
          breadcrumbs={[{ label: "Home", href: "/" }, { label: isRegister ? "Join campus" : "Sign in" }]}
          eyebrow={<><Fish size={13} aria-hidden="true" /> Campus Access</>}
          title={isRegister ? "Create your campus account." : "Welcome back to campus."}
          subtitle={isRegister
            ? "One unified student sign-up protected by DPDP notice consent, encrypted proofs, and instant matching alerts."
            : "Sign in to check your submitted reports, track claims, and reveal 6-digit handover passes."}
        />

        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 0.95fr) minmax(0, 1.05fr)", gap: 24, alignItems: "start" }} className="campus-auth-grid">
          <aside style={{ display: "grid", gap: 14 }}>
            <SpotlightCard style={{ padding: 20 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                <strong>AES-256 Encrypted Proofs</strong>
                <LockKeyhole size={16} color="#2dd4bf" />
              </div>
              <p style={{ margin: 0, fontSize: 13.5, color: "var(--text-muted)", lineHeight: 1.6 }}>
                Distinctive item marks and ownership answers are encrypted at rest and isolated from public pages.
              </p>
            </SpotlightCard>
            <SpotlightCard style={{ padding: 20 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                <strong>6-Digit Handover PINs &amp; 2FA</strong>
                <KeyRound size={16} color="#3ab3f8" />
              </div>
              <p style={{ margin: 0, fontSize: 13.5, color: "var(--text-muted)", lineHeight: 1.6 }}>
                Supervised desk handovers verify one-time passes; optional TOTP 2FA keeps every account protected.
              </p>
            </SpotlightCard>
          </aside>

          <SpotlightCard style={{ padding: 28 }}>
            <form onSubmit={submit} method="POST" style={{ display: "grid", gap: 16 }}>
              <h2 style={{ margin: 0, fontSize: 23, fontWeight: 680 }}>
                {isRegister ? "Student Registration" : "Sign in"}
              </h2>

              {isRegister && (
                <div className="campus-auth-two-col" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: 12 }}>
                  <label style={{ display: "grid", gap: 6, fontSize: 13, minWidth: 0 }}>
                    Full name
                    <input name="name" required minLength={2} maxLength={80} placeholder="Maya Patel" style={{ width: "100%", minWidth: 0, boxSizing: "border-box", minHeight: 42, padding: "0 12px", borderRadius: 10, background: "var(--bg-deep)", border: "1px solid var(--border-subtle)", color: "var(--text-primary)" }} />
                  </label>
                  <label style={{ display: "grid", gap: 6, fontSize: 13, minWidth: 0 }}>
                    Department (optional)
                    <input name="department" maxLength={80} placeholder="Computer Science" style={{ width: "100%", minWidth: 0, boxSizing: "border-box", minHeight: 42, padding: "0 12px", borderRadius: 10, background: "var(--bg-deep)", border: "1px solid var(--border-subtle)", color: "var(--text-primary)" }} />
                  </label>
                </div>
              )}

              <label style={{ display: "grid", gap: 6, fontSize: 13, minWidth: 0 }}>
                Campus email address
                <input name="email" type="email" autoComplete="email" required placeholder="student@campus.edu" style={{ width: "100%", minWidth: 0, boxSizing: "border-box", minHeight: 42, padding: "0 12px", borderRadius: 10, background: "var(--bg-deep)", border: "1px solid var(--border-subtle)", color: "var(--text-primary)" }} />
              </label>

              <div style={{ display: "grid", gap: 6 }}>
                <label htmlFor="auth-password" style={{ fontSize: 13 }}>Password</label>
                <div style={{ position: "relative" }}>
                  <input
                    id="auth-password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete={isRegister ? "new-password" : "current-password"}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={isRegister ? "10+ characters with at least one number" : "Enter your password"}
                    style={{ width: "100%", minWidth: 0, boxSizing: "border-box", minHeight: 42, padding: "0 42px 0 12px", borderRadius: 10, background: "var(--bg-deep)", border: "1px solid var(--border-subtle)", color: "var(--text-primary)" }}
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    aria-pressed={showPassword}
                    onClick={() => setShowPassword((v) => !v)}
                    style={{
                      position: "absolute",
                      right: 4,
                      top: "50%",
                      transform: "translateY(-50%)",
                      display: "grid",
                      placeItems: "center",
                      width: 36,
                      height: 36,
                      borderRadius: 8,
                      background: "transparent",
                      border: 0,
                      color: "var(--text-muted)",
                      cursor: "pointer",
                    }}
                  >
                    {showPassword ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
                  </button>
                </div>
                {isRegister && password && (
                  <div style={{ display: "grid", gap: 4, marginTop: 4 }}>
                    <div style={{ height: 4, borderRadius: 999, background: "rgb(255 255 255 / 10%)", overflow: "hidden" }}>
                      <div style={{ width: `${(strength.score / 4) * 100}%`, height: "100%", background: strength.color, transition: "width 180ms ease" }} />
                    </div>
                    <span style={{ fontSize: 11.5, color: strength.color }}>{strength.label}</span>
                  </div>
                )}
              </div>

              {!isRegister && requires2FA && (
                <label style={{ display: "grid", gap: 6, fontSize: 13 }}>
                  2FA Authenticator Code (6 digits)
                  <input value={totpCode} onChange={(e) => setTotpCode(e.target.value)} placeholder="123456" maxLength={6} required style={{ minHeight: 42, padding: "0 12px", borderRadius: 10, background: "var(--bg-deep)", border: "1px solid #3ab3f8", color: "var(--text-primary)" }} />
                </label>
              )}

              {isRegister && (
                <div style={{ display: "grid", gap: 10, padding: 14, borderRadius: 14, background: "var(--bg-deep)", border: "1px solid var(--border-subtle)" }}>
                  <label style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 12.5, color: "var(--text-muted)" }}>
                    <input type="checkbox" name="consentAccepted" required style={{ marginTop: 2 }} />
                    <span>
                      <strong>DPDP Privacy Notice ({DPDP_NOTICE_VERSION}):</strong> We collect your name, campus email, and submitted reports solely for matching lost belongings, verifying ownership claims, and logging supervised desk returns. <Link href="/help?tab=privacy" style={{ color: "#7dd3fc", textDecoration: "underline", textUnderlineOffset: "3px" }}>Read policy</Link>.
                    </span>
                  </label>
                  <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 12.5, color: "var(--text-muted)" }}>
                    <input type="checkbox" checked={isMinor} onChange={(e) => setIsMinor(e.target.checked)} />
                    <span>Account holder is under 18 (requires guardian email consent record)</span>
                  </label>
                  {isMinor && (
                    <input name="guardianEmail" type="email" required placeholder="parent.guardian@email.com" style={{ minHeight: 38, padding: "0 12px", borderRadius: 10, background: "var(--surface-card)", border: "1px solid var(--border-subtle)", color: "var(--text-primary)", fontSize: 13 }} />
                  )}
                </div>
              )}

              {error && (
                <div role="alert" style={{ display: "flex", gap: 8, alignItems: "center", padding: "10px 12px", borderRadius: 12, background: "rgb(248 133 141 / 14%)", border: "1px solid rgb(248 133 141 / 35%)", color: "#f8858d", fontSize: 13 }}>
                  <AlertCircle size={15} /> <span>{error}</span>
                </div>
              )}

              <button type="submit" className={styles.button} disabled={pending} style={{ justifyContent: "center" }}>
                <ShieldCheck size={16} aria-hidden="true" />
                {pending ? "Authenticating..." : isRegister ? "Create campus account" : "Sign in"}
                <ArrowRight size={15} aria-hidden="true" />
              </button>

              <p style={{ margin: 0, fontSize: 13, color: "var(--text-muted)", textAlign: "center" }}>
                {isRegister ? (
                  <>Already have an account? <Link href="/sign-in" style={{ color: "#3ab3f8", fontWeight: 620 }}>Sign in</Link></>
                ) : (
                  <>New to campus? <Link href="/signup" style={{ color: "#3ab3f8", fontWeight: 620 }}>Join campus</Link></>
                )}
              </p>
            </form>
          </SpotlightCard>
        </div>
      </div>

      <style>{`
        @media (max-width: 860px) {
          .campus-auth-grid { grid-template-columns: 1fr !important; }
        }
        @media (max-width: 600px) {
          .campus-auth-two-col { grid-template-columns: 1fr !important; }
        }
      `}</style>
    </div>
  );
}
