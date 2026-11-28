import { Suspense } from "react";
import ReportForm from "@/components/sites/campus-lost-found/ReportForm";
import styles from "@/components/sites/campus-lost-found/Campus.module.css";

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

export default function ReportFoundPage() {
  return (
    <Suspense fallback={<ReportFallback />}>
      <ReportForm kind="found" />
    </Suspense>
  );
}
