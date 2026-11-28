import type { ItemCategory } from "@/lib/campus/types";

export interface CategoryMeta {
  name: ItemCategory;
  slug: string;
  color: string;
  illustrationUrl: string;
  keywords: readonly string[];
  verificationPrompts: readonly string[];
}

export const CATEGORY_META: readonly CategoryMeta[] = [
  {
    name: "Electronics",
    slug: "electronics",
    color: "#3ab3f8",
    illustrationUrl: "/images/items/electronics.svg",
    keywords: ["laptop", "phone", "iphone", "airpods", "earbuds", "ipad", "tablet", "charger", "powerbank", "calculator", "mouse", "macbook", "headphones", "watch", "smartwatch"],
    verificationPrompts: [
      "What lock-screen wallpaper or engraving is visible?",
      "Mention case color, sticker markings, or last 4 characters of serial/asset tag.",
    ],
  },
  {
    name: "Keys & Access Cards",
    slug: "keys",
    color: "#e1b764",
    illustrationUrl: "/images/items/keys.svg",
    keywords: ["key", "keys", "keychain", "lanyard", "fob", "rfid", "bike lock", "hostel key"],
    verificationPrompts: [
      "How many metal keys are on the ring and what color/shape is the keychain?",
      "Mention any door number tag or lanyard inscription.",
    ],
  },
  {
    name: "Bags & Backpacks",
    slug: "bags",
    color: "#8a6fd7",
    illustrationUrl: "/images/items/bags.svg",
    keywords: ["bag", "backpack", "tote", "duffel", "pouch", "Messenger", "satchel", "sling", "sleeve"],
    verificationPrompts: [
      "Name 2 items stored inside the main or front pocket.",
      "Mention any enamel pin, patch, or tag on the zipper/strap.",
    ],
  },
  {
    name: "IDs & Cards",
    slug: "ids",
    color: "#2dd4bf",
    illustrationUrl: "/images/items/ids.svg",
    keywords: ["id", "student card", "library card", "metro card", "pass", "badge", "passport", "license"],
    verificationPrompts: [
      "Full name printed on the card and department / last 4 digits of ID.",
      "Mention any card holder sleeve design or sticker.",
    ],
  },
  {
    name: "Wallets",
    slug: "wallets",
    color: "#f8858d",
    illustrationUrl: "/images/items/wallets.svg",
    keywords: ["wallet", "purse", "cardholder", "coin pouch", "leather bifold"],
    verificationPrompts: [
      "Name two cards inside (bank/transit/loyalty) without entering full card numbers.",
      "Approximate contents (receipt, photo, currency notes) or inner lining color.",
    ],
  },
  {
    name: "Outerwear",
    slug: "outerwear",
    color: "#bc5ae6",
    illustrationUrl: "/images/items/outerwear.svg",
    keywords: ["jacket", "hoodie", "coat", "cardigan", "sweater", "raincoat", "cap", "beanie", "scarf"],
    verificationPrompts: [
      "Mention the brand label, size tag, or anything left in the pockets.",
      "Note any unique cuff wear, hem mark, or custom pin.",
    ],
  },
  {
    name: "Accessories",
    slug: "accessories",
    color: "#bee6fc",
    illustrationUrl: "/images/items/accessories.svg",
    keywords: ["umbrella", "glasses", "sunglasses", "watch", "ring", "bracelet", "jewelry", "hair clip", "case"],
    verificationPrompts: [
      "Describe a small scratch, inscription, lens tint, or inner case detail.",
      "Where did you last remove or stow this accessory?",
    ],
  },
  {
    name: "Books & Notes",
    slug: "books",
    color: "#7dd3fc",
    illustrationUrl: "/images/items/books.svg",
    keywords: ["notebook", "textbook", "book", "binder", "folder", "sketchbook", "journal", "notes"],
    verificationPrompts: [
      "Course code, professor name, or handwriting note inside the cover.",
      "Describe bookmark, sticky tabs, or diagrams on the first few pages.",
    ],
  },
  {
    name: "Water Bottles",
    slug: "bottles",
    color: "#38bdf8",
    illustrationUrl: "/images/items/bottles.svg",
    keywords: ["bottle", "flask", "hydro", "tumbler", "thermos", "mug", "yeti"],
    verificationPrompts: [
      "Describe stickers, dent location, lid style, or engraved initials on the base.",
      "What strap or silicone boot color is fitted?",
    ],
  },
  {
    name: "Lab & Sports Gear",
    slug: "gear",
    color: "#fb923c",
    illustrationUrl: "/images/items/gear.svg",
    keywords: ["lab coat", "goggles", "racket", "badminton", "basketball", "tennis", "helmet", "tripod", "caliper"],
    verificationPrompts: [
      "Grip tape color, name tag inside collar, or carry cover details.",
      "Describe a unique scuff or custom calibration mark.",
    ],
  },
];

export function getCategoryMeta(category: string): CategoryMeta {
  return (
    CATEGORY_META.find((c) => c.name.toLowerCase() === category.toLowerCase()) ??
    CATEGORY_META[6]
  );
}

export function suggestCategoryFromText(text: string): ItemCategory | null {
  const lower = text.toLowerCase();
  for (const cat of CATEGORY_META) {
    if (cat.keywords.some((kw) => lower.includes(kw))) {
      return cat.name;
    }
  }
  return null;
}

export function generateCategorySvgArtwork(meta: CategoryMeta): string {
  const bg = "#0c1430";
  const accent = meta.color;
  const shapes: Record<string, string> = {
    electronics: `<rect x="132" y="84" width="216" height="136" rx="18" fill="#111c40" stroke="${accent}" stroke-width="3"/><rect x="150" y="102" width="180" height="88" rx="8" fill="#060b1f"/><circle cx="240" cy="206" r="6" fill="${accent}"/><path d="M180 232h120" stroke="${accent}" stroke-width="4" stroke-linecap="round"/>`,
    keys: `<circle cx="195" cy="145" r="34" fill="none" stroke="${accent}" stroke-width="5"/><circle cx="195" cy="145" r="14" fill="#111c40" stroke="#bee6fc" stroke-width="2"/><path d="M226 152h98l12 12-10 12h-16v14h-22v-14h-62" fill="none" stroke="${accent}" stroke-width="5" stroke-linejoin="round"/>`,
    bags: `<rect x="166" y="102" width="148" height="148" rx="28" fill="#111c40" stroke="${accent}" stroke-width="3"/><path d="M204 102c0-20 16-32 36-32s36 12 36 32" fill="none" stroke="${accent}" stroke-width="4"/><rect x="190" y="158" width="100" height="62" rx="14" fill="#060b1f" stroke="${accent}" stroke-width="2"/><path d="M214 158v16M266 158v16" stroke="#bee6fc" stroke-width="3" stroke-linecap="round"/>`,
    ids: `<rect x="122" y="92" width="236" height="146" rx="18" fill="#111c40" stroke="${accent}" stroke-width="3"/><circle cx="176" cy="148" r="22" fill="#060b1f" stroke="${accent}" stroke-width="2.5"/><path d="M148 202c6-16 50-16 56 0" fill="none" stroke="${accent}" stroke-width="3"/><path d="M228 134h96M228 160h78M228 186h56" stroke="#bee6fc" stroke-width="4" stroke-linecap="round"/>`,
    wallets: `<rect x="136" y="96" width="208" height="136" rx="22" fill="#111c40" stroke="${accent}" stroke-width="3"/><rect x="268" y="140" width="84" height="48" rx="14" fill="#060b1f" stroke="${accent}" stroke-width="2.5"/><circle cx="294" cy="164" r="7" fill="${accent}"/>`,
    outerwear: `<path d="M180 96l36-18h48l36 18 32 42-28 24-16-18v104H192V144l-16 18-28-24z" fill="#111c40" stroke="${accent}" stroke-width="3" stroke-linejoin="round"/><path d="M240 82v166" stroke="${accent}" stroke-width="2.5" stroke-dasharray="6 5"/>`,
    accessories: `<circle cx="192" cy="164" r="36" fill="#111c40" stroke="${accent}" stroke-width="4"/><circle cx="288" cy="164" r="36" fill="#111c40" stroke="${accent}" stroke-width="4"/><path d="M228 160c8-8 16-8 24 0" fill="none" stroke="#bee6fc" stroke-width="4" stroke-linecap="round"/>`,
    books: `<rect x="148" y="84" width="184" height="156" rx="14" fill="#111c40" stroke="${accent}" stroke-width="3"/><path d="M184 84v156" stroke="${accent}" stroke-width="3"/><path d="M210 124h92M210 152h78M210 180h62" stroke="#bee6fc" stroke-width="4" stroke-linecap="round"/>`,
    bottles: `<rect x="202" y="96" width="76" height="154" rx="20" fill="#111c40" stroke="${accent}" stroke-width="3"/><rect x="218" y="70" width="44" height="26" rx="8" fill="#060b1f" stroke="${accent}" stroke-width="3"/><path d="M216 154h48" stroke="#bee6fc" stroke-width="3" stroke-linecap="round"/>`,
    gear: `<ellipse cx="222" cy="144" rx="46" ry="58" transform="rotate(-24 222 144)" fill="#111c40" stroke="${accent}" stroke-width="3"/><path d="M248 192l44 58" stroke="${accent}" stroke-width="7" stroke-linecap="round"/><path d="M196 122l52 44M204 166l36-44" stroke="#bee6fc" stroke-width="2" opacity="0.65"/>`,
  };
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 320" width="480" height="320" role="img" aria-label="${meta.name}">
  <defs>
    <radialGradient id="g" cx="50%" cy="42%" r="65%">
      <stop offset="0%" stop-color="${accent}" stop-opacity="0.28"/>
      <stop offset="65%" stop-color="#111c40" stop-opacity="0.6"/>
      <stop offset="100%" stop-color="${bg}" stop-opacity="1"/>
    </radialGradient>
  </defs>
  <rect width="480" height="320" fill="${bg}"/>
  <rect width="480" height="320" fill="url(#g)"/>
  ${shapes[meta.slug] ?? shapes.accessories}
  <text x="240" y="288" text-anchor="middle" fill="#9fb0d0" font-family="Inter, system-ui, sans-serif" font-size="13" font-weight="600" letter-spacing="0.08em">${meta.name.toUpperCase()}</text>
</svg>`;
}
