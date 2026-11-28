import { CampusMapExplorer } from "@/components/sites/campus-lost-found/CampusMapClient";
import styles from "@/components/sites/campus-lost-found/Campus.module.css";

export const metadata = {
  title: "Campus Map | Campus Lost & Found",
  description: "Explore spatial hotspots, building lost & found desks, and live open hours across campus.",
};

export default function CampusMapPage() {
  return (
    <div className={styles.pageSurface}>
      <div className={styles.contentShell}>
        <CampusMapExplorer />
      </div>
    </div>
  );
}
