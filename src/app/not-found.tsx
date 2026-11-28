import Link from "next/link";
import { Compass } from "lucide-react";
import styles from "@/components/sites/campus-lost-found/Campus.module.css";

export default function NotFound() {
  return (
    <div className={styles.pageSurface}>
      <div className={styles.contentShell} style={{ textAlign: "center", paddingBlock: 72 }}>
        <div style={{ display: "inline-flex", padding: 16, borderRadius: 20, background: "rgb(58 179 248 / 14%)", color: "#3ab3f8", marginBottom: 18 }}>
          <Compass size={32} aria-hidden="true" />
        </div>
        <h1 style={{ fontSize: 38, margin: "0 0 12px" }}>Page drifted off the map.</h1>
        <p style={{ color: "var(--text-muted)", maxWidth: "44ch", margin: "0 auto 24px", lineHeight: 1.6 }}>
          We couldn&apos;t find the campus page you requested. Explore open reports or return home cleanly.
        </p>
        <div style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" }}>
          <Link className={styles.button} href="/">Return Home</Link>
          <Link className={styles.buttonSecondary} href="/browse">Browse Lost &amp; Found</Link>
        </div>
      </div>
    </div>
  );
}
