import { Suspense } from "react";
import type { Metadata } from "next";
import BrowseItems from "@/components/sites/campus-lost-found/BrowseItems";
import styles from "@/components/sites/campus-lost-found/Campus.module.css";

export const metadata: Metadata = {
  title: "Browse Items | Fish Web",
  description: "Search and filter lost and found belongings across campus on Fish Web.",
};

function BrowseFallback() {
  return (
    <div className={styles.pageSurface} style={{ minHeight: "120vh" }}>
      <div className={styles.contentShell}>
        <div className="campus-skeleton" style={{ height: 140, marginBottom: 20 }} />
        <div className="campus-skeleton" style={{ height: 420 }} />
      </div>
    </div>
  );
}

export default function BrowsePage() {
  return <Suspense fallback={<BrowseFallback />}><BrowseItems /></Suspense>;
}
