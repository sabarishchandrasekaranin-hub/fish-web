import type { ItemCategory } from "@/lib/campus/types";

export interface CategoryMeta {
  name: ItemCategory;
  slug: string;
  color: string;
  illustrationUrl: string;
  subTypes: readonly string[];
  keywords: readonly string[];
  verificationPrompts: readonly string[];
}

const LEGACY_CATEGORY_MAP: Record<string, ItemCategory> = {
  "electronics": "Electronics",
  "keys & access cards": "Keys and Access cards",
  "keys and access cards": "Keys and Access cards",
  "keys": "Keys and Access cards",
  "wallets": "Wallet",
  "wallet": "Wallet",
  "ids & cards": "IDs and Documents",
  "ids and documents": "IDs and Documents",
  "documents": "IDs and Documents",
  "bags & backpacks": "Bags and Backpacks",
  "bags and backpacks": "Bags and Backpacks",
  "outerwear": "Clothing and Outerwear",
  "clothing": "Clothing and Outerwear",
  "clothing and outerwear": "Clothing and Outerwear",
  "books & notes": "Books and Notes",
  "books and notes": "Books and Notes",
  "water bottles": "Bottles and Lunch boxes",
  "bottles and lunch boxes": "Bottles and Lunch boxes",
  "lab & sports gear": "Sports and Lab gear",
  "sports and lab gear": "Sports and Lab gear",
  "accessories": "Accessories and Other",
  "accessories and other": "Accessories and Other",
  "other": "Accessories and Other",
};

export const CATEGORY_META: readonly CategoryMeta[] = [
  {
    name: "Electronics",
    slug: "electronics",
    color: "#3ab3f8",
    illustrationUrl: "/images/items/electronics.svg",
    subTypes: ["Phone", "Laptop", "Earbuds", "Charger", "Calculator / Tablet"],
    keywords: ["laptop", "phone", "iphone", "airpods", "earbuds", "ipad", "tablet", "charger", "powerbank", "calculator", "mouse", "macbook", "headphones", "watch", "smartwatch", "usb", "keyboard"],
    verificationPrompts: [
      "What lock-screen wallpaper or engraving is visible?",
      "Mention case color, sticker markings, or last 4 characters of serial/asset tag.",
    ],
  },
  {
    name: "Keys and Access cards",
    slug: "keys",
    color: "#f5c04a",
    illustrationUrl: "/images/items/keys.svg",
    subTypes: ["Hostel Key", "Access Card", "Bike Lock Key", "Keychain / Lanyard"],
    keywords: ["key", "keys", "keychain", "lanyard", "fob", "rfid", "bike lock", "hostel key", "padlock", "access card"],
    verificationPrompts: [
      "How many metal keys are on the ring and what color/shape is the keychain?",
      "Mention any door number tag or lanyard inscription.",
    ],
  },
  {
    name: "Wallet",
    slug: "wallets",
    color: "#ffe08a",
    illustrationUrl: "/images/items/wallets.svg",
    subTypes: ["Leather Bifold", "Cardholder", "Coin Pouch", "Zip Wallet"],
    keywords: ["wallet", "purse", "cardholder", "coin pouch", "leather bifold"],
    verificationPrompts: [
      "Name two cards inside (bank/transit/loyalty) without entering full card numbers.",
      "Approximate contents (receipt, photo, currency notes) or inner lining color.",
    ],
  },
  {
    name: "IDs and Documents",
    slug: "ids",
    color: "#2dd4bf",
    illustrationUrl: "/images/items/ids.svg",
    subTypes: ["Student ID", "Transit Card", "Passport / Permit", "Academic Papers"],
    keywords: ["id", "student card", "library card", "metro card", "pass", "badge", "passport", "license", "document"],
    verificationPrompts: [
      "Full name printed on the card and department / last 4 digits of ID.",
      "Mention any card holder sleeve design or sticker.",
    ],
  },
  {
    name: "Bags and Backpacks",
    slug: "bags",
    color: "#60a5fa",
    illustrationUrl: "/images/items/bags.svg",
    subTypes: ["Backpack", "Laptop Sleeve", "Tote Bag", "Messenger / Duffel"],
    keywords: ["bag", "backpack", "tote", "duffel", "pouch", "messenger", "satchel", "sling", "sleeve"],
    verificationPrompts: [
      "Name 2 items stored inside the main or front pocket.",
      "Mention any enamel pin, patch, or tag on the zipper/strap.",
    ],
  },
  {
    name: "Clothing and Outerwear",
    slug: "outerwear",
    color: "#f5c04a",
    illustrationUrl: "/images/items/outerwear.svg",
    subTypes: ["Jacket / Bomber", "Hoodie / Vest", "Cap / Hat", "Scarf / Gloves"],
    keywords: ["jacket", "hoodie", "coat", "cardigan", "sweater", "raincoat", "cap", "beanie", "scarf", "vest"],
    verificationPrompts: [
      "Mention the brand label, size tag, or anything left in the pockets.",
      "Note any unique cuff wear, hem mark, or custom pin.",
    ],
  },
  {
    name: "Books and Notes",
    slug: "books",
    color: "#7dd3fc",
    illustrationUrl: "/images/items/books.svg",
    subTypes: ["Textbook", "Notebook", "Sketchbook / Journal", "Binder"],
    keywords: ["notebook", "textbook", "book", "binder", "folder", "sketchbook", "journal", "notes"],
    verificationPrompts: [
      "Course code, professor name, or handwriting note inside the cover.",
      "Describe bookmark, sticky tabs, or diagrams on the first few pages.",
    ],
  },
  {
    name: "Bottles and Lunch boxes",
    slug: "bottles",
    color: "#38bdf8",
    illustrationUrl: "/images/items/bottles.svg",
    subTypes: ["Insulated Flask", "Water Bottle", "Travel Mug", "Lunch Box"],
    keywords: ["bottle", "flask", "hydro", "tumbler", "thermos", "mug", "yeti", "lunch", "bento"],
    verificationPrompts: [
      "Describe stickers, dent location, lid style, or engraved initials on the base.",
      "What strap or silicone boot color is fitted?",
    ],
  },
  {
    name: "Sports and Lab gear",
    slug: "gear",
    color: "#fb923c",
    illustrationUrl: "/images/items/gear.svg",
    subTypes: ["Lab Coat / Goggles", "Racket / Ball", "Yoga Mat", "Tripod / Kit"],
    keywords: ["lab coat", "goggles", "racket", "badminton", "basketball", "tennis", "helmet", "tripod", "caliper", "yoga"],
    verificationPrompts: [
      "Grip tape color, name tag inside collar, or carry cover details.",
      "Describe a unique scuff or custom calibration mark.",
    ],
  },
  {
    name: "Accessories and Other",
    slug: "accessories",
    color: "#93c5fd",
    illustrationUrl: "/images/items/accessories.svg",
    subTypes: ["Glasses / Sunglasses", "Watch / Jewelry", "Umbrella", "Other Item"],
    keywords: ["umbrella", "glasses", "sunglasses", "watch", "ring", "bracelet", "jewelry", "hair clip", "case"],
    verificationPrompts: [
      "Describe a small scratch, inscription, lens tint, or inner case detail.",
      "Where did you last remove or stow this accessory?",
    ],
  },
];

const STORED_CATEGORY_ALIASES: Record<ItemCategory, readonly string[]> = {
  "Electronics": ["Electronics", "electronics"],
  "Keys and Access cards": ["Keys and Access cards", "Keys & Access Cards", "Keys and Access Cards", "Keys"],
  "Wallet": ["Wallet", "Wallets"],
  "IDs and Documents": ["IDs and Documents", "IDs & Cards", "Documents"],
  "Bags and Backpacks": ["Bags and Backpacks", "Bags & Backpacks"],
  "Clothing and Outerwear": ["Clothing and Outerwear", "Outerwear", "Clothing"],
  "Books and Notes": ["Books and Notes", "Books & Notes"],
  "Bottles and Lunch boxes": ["Bottles and Lunch boxes", "Water Bottles"],
  "Sports and Lab gear": ["Sports and Lab gear", "Lab & Sports Gear"],
  "Accessories and Other": ["Accessories and Other", "Accessories", "Other"],
};

export function normalizeCategoryName(category: string): string {
  const clean = category.trim().toLowerCase();
  if (clean && Object.hasOwn(LEGACY_CATEGORY_MAP, clean)) {
    return LEGACY_CATEGORY_MAP[clean];
  }
  const direct = CATEGORY_META.find((c) => c.name.toLowerCase() === clean);
  return direct ? direct.name : (category.trim() || "Accessories and Other");
}

export function getCategoryAliases(category: string): string[] {
  const canonical = normalizeCategoryName(category) as ItemCategory;
  const aliases = STORED_CATEGORY_ALIASES[canonical];
  if (!aliases) return [category.trim()].filter(Boolean);
  return [...new Set([canonical, ...aliases, category.trim()].filter(Boolean))];
}

export function getCategoryMeta(category: string): CategoryMeta {
  const canonical = normalizeCategoryName(category);
  return CATEGORY_META.find((c) => c.name === canonical) ?? CATEGORY_META[CATEGORY_META.length - 1];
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

export function extractSubTypeFromTags(tags: readonly string[] | undefined): string | null {
  if (!Array.isArray(tags)) return null;
  const hit = tags.find((t) => t.startsWith("subtype:"));
  return hit ? hit.slice(8) : null;
}
