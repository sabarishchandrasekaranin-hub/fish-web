"use client";

import Link from "next/link";
import { AlertTriangle, RotateCcw } from "lucide-react";
import styles from "@/components/sites/campus-lost-found/Campus.module.css";

export default function GlobalRouteError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className={styles.pageSurface}>
      <div className={styles.contentShell} style={{ textAlign: "center", paddingBlock: 72 }}>
        <div style={{ display: "inline-flex", padding: 16, borderRadius: 20, background: "rgb(248 133 141 / 14%)", color: "#f8858d", marginBottom: 18 }}>
          <AlertTriangle size={32} aria-hidden="true" />
        </div>
        <h1 style={{ fontSize: 34, margin: "0 0 12px" }}>Something interrupted this view.</h1>
        <p style={{ color: "var(--text-muted)", maxWidth: "46ch", margin: "0 auto 24px", lineHeight: 1.6 }}>
          Your campus reports and encrypted data remain untouched. Retry loading or navigate back safely.
        </p>
        <div style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" }}>
          <button type="button" className={styles.button} onClick={reset}>
            <RotateCcw size={15} aria-hidden="true" /> Retry page
          </button>
          <Link className={styles.buttonSecondary} href="/">Home</Link>
        </div>
      </div>
    </div>
  );
}
