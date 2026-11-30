"use client";

import Image from "next/image";
import { ArrowUpRight, CalendarDays, MapPin } from "lucide-react";
import type { PublicItem } from "@/lib/campus/types";
import { CategoryBadge, HighlightMatch, StatusChip } from "@/components/ui/CampusUI";
import { TransitionLink } from "@/components/sites/campus-lost-found/TransitionLink";
import styles from "@/components/sites/campus-lost-found/Campus.module.css";

export default function ItemCard({
  item,
  query = "",
  onQuickPreview,
}: {
  item: PublicItem;
  query?: string;
  onQuickPreview?: (item: PublicItem) => void;
}) {
  const date = new Intl.DateTimeFormat("en", { month: "short", day: "numeric" }).format(new Date(item.occurredAt));
  const mediaSrc = item.imageUrl || item.illustrationUrl;

  return (
    <article
      className={`${styles.itemCard} campus-spotlight`}
      style={{
        borderRadius: 28,
        background: "linear-gradient(155deg, rgb(15 45 107 / 88%), rgb(10 31 77 / 96%))",
      }}
    >
      <div style={{ position: "relative", overflow: "hidden", borderRadius: "28px 28px 0 0" }}>
        <Image
          data-morph-target="true"
          className={styles.itemImage}
          src={mediaSrc}
          alt={item.title}
          width={720}
          height={460}
          loading="lazy"
          unoptimized
        />
        <span
          style={{
            position: "absolute",
            top: 12,
            left: 12,
            padding: "4px 9px",
            borderRadius: 999,
            fontSize: 11,
            fontWeight: 700,
            letterSpacing: "0.04em",
            color: "#ffe08a",
            background: "rgb(6 18 46 / 84%)",
            border: "1px solid rgb(245 192 74 / 36%)",
          }}
        >
          {item.referenceCode}
        </span>
        {onQuickPreview && (
          <button
            type="button"
            onClick={() => onQuickPreview(item)}
            style={{
              position: "absolute",
              bottom: 12,
              right: 12,
              padding: "6px 12px",
              borderRadius: 999,
              border: "1px solid rgb(245 192 74 / 45%)",
              background: "rgb(6 18 46 / 88%)",
              color: "#ffe08a",
              fontSize: 11.5,
              fontWeight: 680,
              cursor: "pointer",
            }}
          >
            Quick preview
          </button>
        )}
      </div>

      <div className={styles.itemCardBody}>
        <div className={styles.itemMeta} style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
          <StatusChip status={item.kind} />
          <CategoryBadge category={item.category} />
          {item.subType && (
            <span
              style={{
                padding: "3px 8px",
                borderRadius: 999,
                fontSize: 11,
                fontWeight: 600,
                color: "#a9b8d9",
                background: "rgb(255 255 255 / 7%)",
                border: "1px solid rgb(255 255 255 / 12%)",
              }}
            >
              {item.subType}
            </span>
          )}
        </div>
        <h3>
          <HighlightMatch text={item.title} query={query} />
        </h3>
        <p>
          <HighlightMatch text={item.description} query={query} />
        </p>
        <div className={styles.itemDetails}>
          <span><MapPin size={13} aria-hidden="true" /> {item.building || item.location}</span>
          <span><CalendarDays size={13} aria-hidden="true" /> {date}</span>
        </div>
        <TransitionLink
          className={styles.itemCardAction}
          href={`/items/${item.id}`}
          morphName={`item-hero-${item.id}`}
        >
          View details <ArrowUpRight size={14} aria-hidden="true" />
        </TransitionLink>
      </div>
    </article>
  );
}
