import { Suspense } from "react";
import HelpCenterClient from "@/components/sites/campus-lost-found/HelpCenterClient";
import styles from "@/components/sites/campus-lost-found/Campus.module.css";

export const metadata = {
  title: "Help & Privacy | Campus Lost & Found",
  description: "FAQ, DPDP privacy guidelines, campus desk safety rules, and Help Desk contact form.",
};

function HelpFallback() {
  return (
    <div className={styles.pageSurface} style={{ minHeight: "120vh" }}>
      <div className={styles.contentShell}>
        <div className="campus-skeleton" style={{ height: 140, marginBottom: 20 }} />
        <div className="campus-skeleton" style={{ height: 380 }} />
      </div>
    </div>
  );
}

export default function HelpPage() {
  return (
    <Suspense fallback={<HelpFallback />}>
      <HelpCenterClient />
    </Suspense>
  );
}
