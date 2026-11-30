import { Suspense } from "react";
import type { Metadata } from "next";
import ReportForm from "@/components/sites/campus-lost-found/ReportForm";
import styles from "@/components/sites/campus-lost-found/Campus.module.css";

export const metadata: Metadata = {
  title: "Report Lost Item | Fish Web",
  description: "Report a missing item on Fish Web with encrypted verification clues.",
};

function ReportFallback() {
  return (
    <div className={styles.pageSurface} style={{ minHeight: "120vh" }}>
      <div className={styles.contentShell}>
        <div className="campus-skeleton" style={{ height: 140, marginBottom: 20 }} />
        <div className="campus-skeleton" style={{ height: 520 }} />
      </div>
    </div>
  );
}

export default function ReportLostPage() {
  return (
    <Suspense fallback={<ReportFallback />}>
      <ReportForm kind="lost" />
    </Suspense>
  );
}
