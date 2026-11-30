"use client";

import { useEffect, useMemo, useRef, useState, type DragEvent, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import {
  AlertCircle,
  ArrowRight,
  Backpack,
  BookOpen,
  Building2,
  Camera,
  CheckCircle2,
  CreditCard,
  Crop,
  Dumbbell,
  GlassWater,
  ImagePlus,
  KeyRound,
  Laptop,
  LockKeyhole,
  PackageSearch,
  ShieldCheck,
  Shirt,
  Sparkles,
  Trash2,
  Wallet,
} from "lucide-react";
import { CAMPUS_BUILDINGS, isDeskOpenNow } from "@/lib/campus/buildings";
import { getCategoryMeta, suggestCategoryFromText } from "@/lib/campus/categories";
import { DPDP_NOTICE_VERSION, campusLocations, itemCategories, type FinderMode, type ItemKind, type PublicItem, type SafeUser } from "@/lib/campus/types";
import { useCampusCatalog } from "@/components/sites/campus-lost-found/useCampusCatalog";
import { useToast } from "@/components/ui/ToastProvider";
import { BentoGrid, BentoTile, ScoreRing } from "@/components/ui/BentoSystem";
import { PageHeader, StatusChip, WorkflowStepper } from "@/components/ui/CampusUI";
import styles from "@/components/sites/campus-lost-found/Campus.module.css";

interface PreviewMatch { item: PublicItem; score: number; reasons: string[] }

const DIRECT_UPLOAD_MIMES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_UPLOAD_DIMENSION = 1600;
const TARGET_UPLOAD_BYTES = 2_800_000;

function isSupportedImageFile(file: File): boolean {
  const mime = file.type.toLowerCase();
  if (DIRECT_UPLOAD_MIMES.has(mime) || mime === "image/heic" || mime === "image/heif") {
    return true;
  }
  return /\.(jpe?g|png|webp|heic|heif)$/i.test(file.name);
}

async function decodeImageSource(file: File): Promise<{
  width: number;
  height: number;
  draw: (ctx: CanvasRenderingContext2D, sx: number, sy: number, sw: number, sh: number, dw: number, dh: number) => void;
  cleanup: () => void;
}> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        width: bitmap.width,
        height: bitmap.height,
        draw: (ctx, sx, sy, sw, sh, dw, dh) => ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, dw, dh),
        cleanup: () => bitmap.close?.(),
      };
    } catch {
      // Safari/older WebKit fallback via HTMLImageElement below
    }
  }

  const objectUrl = URL.createObjectURL(file);
  const img = new Image();
  img.decoding = "async";
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error("Could not decode image"));
    img.src = objectUrl;
  });

  return {
    width: img.naturalWidth,
    height: img.naturalHeight,
    draw: (ctx, sx, sy, sw, sh, dw, dh) => ctx.drawImage(img, sx, sy, sw, sh, 0, 0, dw, dh),
    cleanup: () => URL.revokeObjectURL(objectUrl),
  };
}

async function encodeCanvasBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  const toBlob = (mime: string, q: number) =>
    new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime, q));

  const webp = await toBlob("image/webp", quality);
  if (webp && webp.type === "image/webp") return webp;
  return toBlob("image/jpeg", quality);
}

async function prepareUploadImage(file: File): Promise<File> {
  const mime = file.type.toLowerCase();
  const isHeic = mime === "image/heic" || mime === "image/heif" || /\.(heic|heif)$/i.test(file.name);
  if (!isHeic && DIRECT_UPLOAD_MIMES.has(mime) && file.size <= TARGET_UPLOAD_BYTES) {
    return file;
  }

  const source = await decodeImageSource(file);
  try {
    const scale = Math.min(1, MAX_UPLOAD_DIMENSION / Math.max(source.width, source.height, 1));
    const targetW = Math.max(1, Math.round(source.width * scale));
    const targetH = Math.max(1, Math.round(source.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    source.draw(ctx, 0, 0, source.width, source.height, targetW, targetH);

    let blob = await encodeCanvasBlob(canvas, 0.86);
    if (blob && blob.size > TARGET_UPLOAD_BYTES) {
      blob = await encodeCanvasBlob(canvas, 0.72);
    }
    if (!blob) return file;

    const ext = blob.type === "image/webp" ? ".webp" : ".jpg";
    const baseName = file.name.replace(/\.[^.]+$/, "") || "report-photo";
    return new File([blob], `${baseName}${ext}`, { type: blob.type });
  } finally {
    source.cleanup();
  }
}

const COLOR_SWATCHES = [
  { name: "Black", hex: "#1e293b" },
  { name: "Silver / Gray", hex: "#94a3b8" },
  { name: "Navy / Blue", hex: "#1d4ed8" },
  { name: "Brown / Tan", hex: "#92400e" },
  { name: "Olive / Emerald", hex: "#15803d" },
  { name: "Gold / Amber", hex: "#f5c04a" },
  { name: "Burgundy / Coral", hex: "#dc2626" },
  { name: "White / Cream", hex: "#f8fafc" },
] as const;

function categoryIcon(name: string) {
  switch (name) {
    case "Electronics": return Laptop;
    case "Keys and Access cards": return KeyRound;
    case "Wallet": return Wallet;
    case "IDs and Documents": return CreditCard;
    case "Bags and Backpacks": return Backpack;
    case "Clothing and Outerwear": return Shirt;
    case "Books and Notes": return BookOpen;
    case "Bottles and Lunch boxes": return GlassWater;
    case "Sports and Lab gear": return Dumbbell;
    default: return Sparkles;
  }
}

function localOffsetDate(daysAgo: number): string {
  const target = new Date(Date.now() - daysAgo * 86_400_000);
  return new Date(target.getTime() - target.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

export default function ReportForm({ kind }: { kind: ItemKind }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { pushToast } = useToast();
  const { catalog, catalogError, retryCatalog } = useCampusCatalog();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [user, setUser] = useState<SafeUser | null>(null);
  const [step, setStep] = useState(0);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<string>("Electronics");
  const [subType, setSubType] = useState<string>("");
  const [brand, setBrand] = useState("");
  const [color, setColor] = useState("");
  const [building, setBuilding] = useState<string>(() => searchParams.get("building") || "Main Library");
  const [spot, setSpot] = useState("");
  const [occurredDate, setOccurredDate] = useState(localOffsetDate(0));
  const [approxTime, setApproxTime] = useState("Afternoon (12:00–17:00)");
  const [description, setDescription] = useState("");
  const [condition, setCondition] = useState("Good");
  const [finderMode, setFinderMode] = useState<FinderMode>("handed_desk");
  const [privateDetails, setPrivateDetails] = useState("");
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [croppedFile, setCroppedFile] = useState<File | null>(null);
  const [liveMatches, setLiveMatches] = useState<PreviewMatch[]>([]);
  const [loadingMatches, setLoadingMatches] = useState(false);
  const [createdItem, setCreatedItem] = useState<PublicItem | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [draftReady, setDraftReady] = useState(false);

  const draftKey = `campus_report_draft_${kind}`;
  const categoryOptions: readonly string[] = catalog?.categories ?? itemCategories;
  const buildingOptions: readonly string[] = catalog?.locations ?? campusLocations;
  const optionsAvailable = !catalog || (categoryOptions.length > 0 && buildingOptions.length > 0);
  const showCatalogError = catalogError || (!optionsAvailable ? "No active report categories or locations are configured." : "");
  const activeFile = croppedFile ?? selectedFile;
  const previewUrl = useMemo(() => (activeFile ? URL.createObjectURL(activeFile) : null), [activeFile]);
  const activeCatMeta = getCategoryMeta(category);

  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl); }, [previewUrl]);

  useEffect(() => {
    fetch("/api/auth/me", { cache: "no-store" })
      .then((res) => res.json() as Promise<{ user: SafeUser | null }>)
      .then((res) => setUser(res.user))
      .catch(() => undefined);

    const timer = window.setTimeout(() => {
      try {
        const saved = localStorage.getItem(draftKey);
        if (saved) {
          const parsed = JSON.parse(saved) as Partial<Record<string, string>>;
          if (parsed.title) setTitle(parsed.title);
          if (parsed.category) setCategory(parsed.category);
          if (parsed.subType) setSubType(parsed.subType);
          if (parsed.brand) setBrand(parsed.brand);
          if (parsed.color) setColor(parsed.color);
          if (parsed.building) setBuilding(parsed.building);
          if (parsed.spot) setSpot(parsed.spot);
          if (parsed.description) setDescription(parsed.description);
          if (parsed.occurredDate) setOccurredDate(parsed.occurredDate);
          if (parsed.approxTime) setApproxTime(parsed.approxTime);
          if (parsed.condition) setCondition(parsed.condition);
          if (parsed.finderMode === "handed_desk" || parsed.finderMode === "dropoff_code" || parsed.finderMode === "keeping_safe") {
            setFinderMode(parsed.finderMode);
          }
        }
      } catch {
        // Ignore draft parse failures
      } finally {
        setDraftReady(true);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [draftKey]);

  useEffect(() => {
    if (!draftReady || createdItem) return;
    try {
      localStorage.setItem(draftKey, JSON.stringify({ title, category, subType, brand, color, building, spot, description, occurredDate, approxTime, condition, finderMode }));
    } catch {
      // Storage unavailable
    }
  }, [approxTime, brand, building, category, color, condition, createdItem, description, draftKey, draftReady, finderMode, occurredDate, spot, subType, title]);

  const suggestedCat = useMemo(() => suggestCategoryFromText(`${title} ${description}`), [description, title]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      if (title.trim().length < 3) {
        setLiveMatches([]);
        setLoadingMatches(false);
        return;
      }
      setLoadingMatches(true);
      const params = new URLSearchParams({
        title: title.trim(),
        category,
        building,
        description: description.slice(0, 120),
        kind,
      });
      fetch(`/api/items/preview-matches?${params.toString()}`, { cache: "no-store", signal: controller.signal })
        .then((res) => res.json() as Promise<{ matches?: PreviewMatch[] }>)
        .then((res) => { if (!controller.signal.aborted) setLiveMatches(res.matches ?? []); })
        .catch(() => undefined)
        .finally(() => { if (!controller.signal.aborted) setLoadingMatches(false); });
    }, 280);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [building, category, description, kind, title]);

  async function applySelectedImage(raw: File | null) {
    if (!raw) {
      setSelectedFile(null);
      setCroppedFile(null);
      return;
    }
    if (!isSupportedImageFile(raw)) {
      pushToast("Unsupported format", "Please attach a JPG, PNG, WebP, or HEIC photo.", "error");
      return;
    }
    try {
      const normalized = await prepareUploadImage(raw);
      setSelectedFile(normalized);
      setCroppedFile(null);
    } catch {
      if (DIRECT_UPLOAD_MIMES.has(raw.type.toLowerCase()) && raw.size <= 5_000_000) {
        setSelectedFile(raw);
        setCroppedFile(null);
      } else {
        pushToast("Image unavailable", "Could not decode HEIC/large photo in this browser. Try JPG or PNG.", "error");
      }
    }
  }

  async function cropCenterSquare() {
    if (!selectedFile) return;
    try {
      const source = await decodeImageSource(selectedFile);
      try {
        const size = Math.min(source.width, source.height);
        const sx = Math.floor((source.width - size) / 2);
        const sy = Math.floor((source.height - size) / 2);
        const canvas = document.createElement("canvas");
        canvas.width = 720;
        canvas.height = 720;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        source.draw(ctx, sx, sy, size, size, 720, 720);
        const blob = await encodeCanvasBlob(canvas, 0.88);
        if (blob) {
          const ext = blob.type === "image/webp" ? "webp" : "jpg";
          setCroppedFile(new File([blob], `cropped.${ext}`, { type: blob.type }));
          pushToast("Image cropped", "Square 1:1 preview crop applied cleanly.", "success");
        }
      } finally {
        source.cleanup();
      }
    } catch {
      pushToast("Crop failed", "Could not crop image in this browser.", "error");
    }
  }

  function handleFileDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    const dropped = event.dataTransfer.files?.[0];
    if (dropped) void applySelectedImage(dropped);
  }

  async function submitReport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user) {
      router.push(`/sign-in?next=${encodeURIComponent(window.location.pathname)}`);
      return;
    }
    const facts = privateDetails.split("\n").map((s) => s.trim()).filter(Boolean);
    if (!facts.length) {
      setError("Add at least one private identifying clue so ownership can be verified securely.");
      return;
    }
    if (!consentAccepted) {
      setError("Accept the DPDP privacy & custody notice to file your report.");
      return;
    }
    if (!categoryOptions.includes(category) || !buildingOptions.includes(building)) {
      setError("Choose an active item category and campus building.");
      return;
    }
    setPending(true);
    setError("");

    const fd = new FormData();
    fd.set("title", title);
    fd.set("category", category);
    if (subType) fd.set("subType", subType);
    fd.set("kind", kind);
    fd.set("brand", brand);
    fd.set("color", color);
    fd.set("building", building);
    fd.set("location", building);
    fd.set("spot", spot);
    fd.set("occurredAt", occurredDate);
    fd.set("approximateTime", approxTime);
    fd.set("description", description);
    fd.set("condition", condition);
    if (kind === "found") fd.set("finderMode", finderMode);
    fd.set("privateDetails", JSON.stringify(facts));
    fd.set("consentAccepted", String(consentAccepted));
    if (activeFile) fd.set("image", activeFile);

    try {
      const response = await fetch("/api/items", { method: "POST", body: fd });
      const data = (await response.json()) as { error?: string; item?: PublicItem };
      if (!response.ok || !data.item) throw new Error(data.error ?? "The report could not be saved.");
      try {
        localStorage.removeItem(draftKey);
      } catch {
        // Storage unavailable
      }
      setCreatedItem(data.item);
      pushToast("Report submitted", `${data.item.referenceCode} is now live.`, "success");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save report.");
    } finally {
      setPending(false);
    }
  }

  const buildingMeta = CAMPUS_BUILDINGS.find((entry) => entry.name === building);
  const deskOpen = buildingMeta ? isDeskOpenNow(buildingMeta) : false;

  const progressRatio = useMemo(() => {
    let score = 0;
    if (title.trim().length >= 3) score += 22;
    if (category) score += 16;
    if (building) score += 16;
    if (description.trim().length >= 10) score += 18;
    if (privateDetails.trim().length >= 3) score += 18;
    if (consentAccepted) score += 10;
    return Math.min(100, score);
  }, [building, category, consentAccepted, description, privateDetails, title]);

  if (createdItem) {
    return (
      <div className={styles.pageSurface}>
        <div className={styles.contentShell}>
          <BentoGrid>
            <BentoTile span={12} tone="cobalt" eyebrow="Published to campus registry" style={{ maxWidth: 720, margin: "0 auto", textAlign: "center", alignItems: "center" }}>
              <div style={{ display: "inline-flex", padding: 14, borderRadius: 22, background: "rgb(45 212 191 / 18%)", color: "#5eead4", marginBottom: 6 }}>
                <CheckCircle2 size={40} aria-hidden="true" />
              </div>
              <h1 style={{ margin: 0, fontSize: 34, fontWeight: 720 }}>Report Published</h1>
              <p style={{ margin: "6px auto 12px", maxWidth: "46ch", color: "var(--text-muted)", fontSize: 15 }}>
                Your {createdItem.kind} report is recorded under reference code <strong style={{ color: "#ffe08a" }}>{createdItem.referenceCode}</strong>.
                {kind === "found" && finderMode === "dropoff_code" && ` Present this drop-off reference or QR code at ${buildingMeta?.deskName ?? `${createdItem.building}’s campus desk`}.`}
              </p>
              <div style={{ display: "flex", justifyContent: "center", gap: 18, alignItems: "center", padding: 18, borderRadius: 18, background: "var(--bg-deep)", border: "1px solid rgb(245 192 74 / 36%)", marginBottom: 12 }}>
                <QRCodeSVG
                  value={new URL(`/track/${createdItem.referenceCode}`, window.location.origin).href}
                  size={96}
                  marginSize={4}
                  title={`Track report ${createdItem.referenceCode}`}
                  style={{ flexShrink: 0, borderRadius: 8 }}
                />
                <div style={{ textAlign: "left" }}>
                  <div style={{ fontSize: 12, color: "var(--text-muted)" }}>Reference Number</div>
                  <div style={{ fontSize: 22, fontWeight: 760, color: "#ffe08a", letterSpacing: "0.02em" }}>{createdItem.referenceCode}</div>
                  <div style={{ fontSize: 12.5, color: "var(--text-muted)", marginTop: 4 }}>{createdItem.building} · {createdItem.category}</div>
                </div>
              </div>
              <div style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" }}>
                <Link className={styles.button} href={`/track/${createdItem.referenceCode}`}>Track status <ArrowRight size={15} /></Link>
                <Link className={styles.buttonSecondary} href={`/items/${createdItem.id}`}>Open listing</Link>
                <Link className={styles.buttonQuiet} href="/dashboard">Go to My Dashboard</Link>
              </div>
            </BentoTile>
          </BentoGrid>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.pageSurface}>
      <div className={styles.contentShell}>
        <PageHeader
          breadcrumbs={[{ label: "Home", href: "/" }, { label: kind === "lost" ? "Report lost item" : "Report found item" }]}
          eyebrow={<><PackageSearch size={13} aria-hidden="true" /> {kind === "lost" ? "Lost Belonging Intake" : "Found Belonging Intake"}</>}
          title={kind === "lost" ? "Report something lost." : "Turn in or log a found item."}
          subtitle={kind === "lost"
            ? "Describe what went missing, see live possible matches while you type, and seal an encrypted ownership clue."
            : "Log custody and location clues cleanly so the rightful owner can verify private details and collect safely."}
        />

        {/* Animated golden progress bar + 3-step stepper */}
        <div style={{ marginBottom: 22, display: "grid", gap: 10 }}>
          <div style={{ height: 6, width: "100%", borderRadius: 999, background: "rgb(255 255 255 / 10%)", overflow: "hidden" }}>
            <div
              style={{
                width: `${progressRatio}%`,
                height: "100%",
                borderRadius: 999,
                background: "var(--gold-gradient)",
                transition: "width 280ms cubic-bezier(0.22, 1, 0.36, 1)",
              }}
            />
          </div>
          <WorkflowStepper steps={["1. Category & Item", "2. Building & Time", "3. Photo & Proof"]} currentIndex={step} />
        </div>

        <form onSubmit={submitReport} style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.38fr) minmax(0, 0.88fr)", gap: 22, alignItems: "start" }} className="campus-report-grid">
          <div style={{ display: "grid", gap: 18, minWidth: 0 }}>
            {/* Bento Tile 1: Category & Details */}
            <BentoTile span={12} tone="cobalt" eyebrow="Step 1 · Category & Clues" title="What kind of item is this?">
              {kind === "found" && (
                <div>
                  <div style={{ fontSize: 13, fontWeight: 650, marginBottom: 8, color: "var(--text-primary)" }}>How is this item handled right now?</div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 10 }}>
                    {([
                      ["handed_desk", "Handed to desk", "Dropped with campus security / desk staff"],
                      ["dropoff_code", "Drop-off with QR code", "Generate label & drop off today"],
                      ["keeping_safe", "Keeping safe", "Holding temporarily until claim verified"],
                    ] as const).map(([mode, label, hint]) => {
                      const active = finderMode === mode;
                      return (
                        <button
                          key={mode}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setFinderMode(mode)}
                          style={{
                            padding: 12,
                            borderRadius: 16,
                            textAlign: "left",
                            border: `1px solid ${active ? "#f5c04a" : "var(--border-subtle)"}`,
                            background: active ? "rgb(245 192 74 / 16%)" : "var(--bg-deep)",
                            cursor: "pointer",
                          }}
                        >
                          <div style={{ fontSize: 13.5, fontWeight: 680, color: active ? "#ffe08a" : "var(--text-primary)" }}>{label}</div>
                          <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 4 }}>{hint}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <label style={{ display: "grid", gap: 6, fontSize: 13.5, fontWeight: 600 }}>
                Item title
                <input
                  required
                  minLength={2}
                  maxLength={100}
                  value={title}
                  onChange={(e) => { setTitle(e.target.value); setStep(0); }}
                  placeholder={kind === "lost" ? "e.g., Space Gray MacBook Air 13-inch Sleeve" : "e.g., Navy Zip Wallet found near food court"}
                  style={{ minHeight: 44, padding: "0 14px", borderRadius: 14, background: "var(--bg-deep)", border: "1px solid rgb(245 192 74 / 28%)", color: "var(--text-primary)", fontSize: 14 }}
                />
              </label>

              {suggestedCat && suggestedCat !== category && categoryOptions.includes(suggestedCat) && (
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "8px 12px", borderRadius: 12, background: "rgb(58 179 248 / 14%)", border: "1px solid rgb(58 179 248 / 32%)", fontSize: 12.5 }}>
                  <span><Sparkles size={13} style={{ display: "inline", marginRight: 6 }} /> Suggested category: <strong>{suggestedCat}</strong></span>
                  <button type="button" onClick={() => { setCategory(suggestedCat); setSubType(""); }} style={{ background: "var(--gold-gradient)", color: "#1a1204", border: 0, borderRadius: 8, padding: "4px 11px", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>Apply</button>
                </div>
              )}

              <div>
                <div style={{ fontSize: 13.5, fontWeight: 600, marginBottom: 8 }}>Select category</div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 140px), 1fr))", gap: 8 }}>
                  {categoryOptions.map((name) => {
                    const meta = getCategoryMeta(name);
                    const Icon = categoryIcon(name);
                    const active = category === name;
                    return (
                      <button
                        key={name}
                        type="button"
                        aria-pressed={active}
                        onClick={() => { setCategory(name); setSubType(""); setStep(0); }}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                          minWidth: 0,
                          padding: "10px 11px",
                          borderRadius: 14,
                          textAlign: "left",
                          fontSize: 12.5,
                          fontWeight: 650,
                          border: `1px solid ${active ? "#f5c04a" : "var(--border-subtle)"}`,
                          background: active ? "linear-gradient(135deg, rgb(255 224 138 / 20%), rgb(245 192 74 / 12%))" : "var(--bg-deep)",
                          color: active ? "#ffe08a" : "var(--text-muted)",
                          cursor: "pointer",
                        }}
                      >
                        <Icon size={15} color={active ? "#f5c04a" : meta.color} aria-hidden="true" style={{ flexShrink: 0 }} />
                        <span style={{ minWidth: 0, overflowWrap: "break-word" }}>{name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {activeCatMeta.subTypes.length > 0 && (
                <div>
                  <div style={{ fontSize: 12.5, fontWeight: 600, color: "var(--text-muted)", marginBottom: 7 }}>Sub-type (optional)</div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 7 }}>
                    {activeCatMeta.subTypes.map((st) => {
                      const active = subType === st;
                      return (
                        <button
                          key={st}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setSubType(active ? "" : st)}
                          style={{
                            padding: "5px 11px",
                            borderRadius: 999,
                            border: `1px solid ${active ? "#f5c04a" : "var(--border-subtle)"}`,
                            background: active ? "var(--gold-gradient)" : "var(--bg-deep)",
                            color: active ? "#1a1204" : "var(--text-muted)",
                            fontSize: 12,
                            fontWeight: 650,
                            cursor: "pointer",
                          }}
                        >
                          {st}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div>
                <div style={{ fontSize: 12.5, fontWeight: 600, color: "var(--text-muted)", marginBottom: 7 }}>Colour swatch</div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 10 }}>
                  {COLOR_SWATCHES.map((sw) => {
                    const active = color === sw.name;
                    return (
                      <button
                        key={sw.name}
                        type="button"
                        onClick={() => setColor(sw.name)}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 6,
                          padding: "5px 10px",
                          borderRadius: 999,
                          border: `1px solid ${active ? "#f5c04a" : "var(--border-subtle)"}`,
                          background: active ? "rgb(245 192 74 / 16%)" : "var(--bg-deep)",
                          color: active ? "#ffe08a" : "var(--text-muted)",
                          fontSize: 12,
                          cursor: "pointer",
                        }}
                      >
                        <span style={{ width: 11, height: 11, borderRadius: "50%", background: sw.hex, border: "1px solid rgb(255 255 255 / 40%)" }} />
                        {sw.name}
                      </button>
                    );
                  })}
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 200px), 1fr))", gap: 12 }}>
                  <label style={{ display: "grid", gap: 6, fontSize: 13, minWidth: 0 }}>
                    Brand / Make (optional)
                    <input value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="Apple, Sony, Muji..." style={{ width: "100%", minWidth: 0, boxSizing: "border-box", minHeight: 40, padding: "0 12px", borderRadius: 10, background: "var(--bg-deep)", border: "1px solid var(--border-subtle)", color: "var(--text-primary)" }} />
                  </label>
                  <label style={{ display: "grid", gap: 6, fontSize: 13, minWidth: 0 }}>
                    Primary Color (optional)
                    <input value={color} onChange={(e) => setColor(e.target.value)} placeholder="Navy, Silver, Olive..." style={{ width: "100%", minWidth: 0, boxSizing: "border-box", minHeight: 40, padding: "0 12px", borderRadius: 10, background: "var(--bg-deep)", border: "1px solid var(--border-subtle)", color: "var(--text-primary)" }} />
                  </label>
                </div>
              </div>
            </BentoTile>

            {/* Bento Tile 2: Location Chips + Campus Building + Date */}
            <BentoTile span={12} tone="raised" eyebrow="Step 2 · Where & When" title="Campus location & timeframe">
              <div style={{ display: "flex", flexWrap: "wrap", gap: 7 }}>
                {buildingOptions.map((loc) => {
                  const active = building === loc;
                  return (
                    <button
                      key={loc}
                      type="button"
                      onClick={() => { setBuilding(loc); setStep(1); }}
                      style={{
                        padding: "6px 12px",
                        borderRadius: 999,
                        border: `1px solid ${active ? "#f5c04a" : "var(--border-subtle)"}`,
                        background: active ? "var(--gold-gradient)" : "var(--bg-deep)",
                        color: active ? "#1a1204" : "var(--text-muted)",
                        fontSize: 12,
                        fontWeight: 660,
                        cursor: "pointer",
                      }}
                    >
                      {loc}
                    </button>
                  );
                })}
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 200px), 1fr))", gap: 12 }}>
                <label style={{ display: "grid", gap: 6, fontSize: 13.5, fontWeight: 600, minWidth: 0 }}>
                  Campus Building
                  <select value={building} onChange={(e) => { setBuilding(e.target.value); setStep(1); }} style={{ width: "100%", minWidth: 0, boxSizing: "border-box", minHeight: 42, padding: "0 12px", borderRadius: 10, background: "var(--bg-deep)", border: "1px solid var(--border-subtle)", color: "var(--text-primary)" }}>
                    {!buildingOptions.includes(building) && <option value={building} disabled>Choose an active building</option>}
                    {buildingOptions.map((name) => {
                      const entry = CAMPUS_BUILDINGS.find((item) => item.name === name);
                      return <option key={name} value={name}>{name}{entry ? ` (${entry.shortCode})` : ""}</option>;
                    })}
                  </select>
                </label>
                <label style={{ display: "grid", gap: 6, fontSize: 13.5, fontWeight: 600, minWidth: 0 }}>
                  Exact spot / floor (optional)
                  <input value={spot} onChange={(e) => { setSpot(e.target.value); setStep(1); }} placeholder="e.g., 2nd floor quiet carrels" style={{ width: "100%", minWidth: 0, boxSizing: "border-box", minHeight: 42, padding: "0 12px", borderRadius: 10, background: "var(--bg-deep)", border: "1px solid var(--border-subtle)", color: "var(--text-primary)" }} />
                </label>
              </div>

              {buildingMeta && (
                <div style={{ padding: 12, borderRadius: 14, background: "var(--bg-deep)", border: "1px solid var(--border-subtle)", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, fontSize: 12.5 }}>
                  <span><Building2 size={13} style={{ display: "inline", marginRight: 6 }} /> Nearest desk: <strong>{buildingMeta.deskName}</strong> ({buildingMeta.deskLocation})</span>
                  <span style={{ color: deskOpen ? "#5eead4" : "#fda4af", fontWeight: 680 }}>{deskOpen ? "Open now" : "After-hours"} · {buildingMeta.hoursLabel}</span>
                </div>
              )}

              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                {([
                  ["Today", localOffsetDate(0)],
                  ["Yesterday", localOffsetDate(1)],
                  ["Earlier this week", localOffsetDate(3)],
                ] as const).map(([label, value]) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => setOccurredDate(value)}
                    style={{
                      padding: "6px 12px",
                      borderRadius: 999,
                      border: `1px solid ${occurredDate === value ? "#3ab3f8" : "var(--border-subtle)"}`,
                      background: occurredDate === value ? "rgb(58 179 248 / 20%)" : "var(--bg-deep)",
                      color: occurredDate === value ? "#7dd3fc" : "var(--text-muted)",
                      fontSize: 12,
                      fontWeight: 650,
                      cursor: "pointer",
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 200px), 1fr))", gap: 12 }}>
                <label style={{ display: "grid", gap: 6, fontSize: 13, minWidth: 0 }}>
                  Date {kind === "lost" ? "lost" : "found"}
                  <input type="date" required max={localOffsetDate(0)} value={occurredDate} onChange={(e) => setOccurredDate(e.target.value)} style={{ width: "100%", minWidth: 0, boxSizing: "border-box", minHeight: 40, padding: "0 12px", borderRadius: 10, background: "var(--bg-deep)", border: "1px solid var(--border-subtle)", color: "var(--text-primary)" }} />
                </label>
                <label style={{ display: "grid", gap: 6, fontSize: 13, minWidth: 0 }}>
                  Condition
                  <select value={condition} onChange={(e) => setCondition(e.target.value)} style={{ width: "100%", minWidth: 0, boxSizing: "border-box", minHeight: 40, padding: "0 12px", borderRadius: 10, background: "var(--bg-deep)", border: "1px solid var(--border-subtle)", color: "var(--text-primary)" }}>
                    <option value="Good">Good condition</option>
                    <option value="Wear visible">Minor wear / scratches</option>
                    <option value="Damaged">Damaged / Cracked</option>
                  </select>
                </label>
              </div>

              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                {["Morning (08:00–12:00)", "Afternoon (12:00–17:00)", "Evening (17:00–22:00)"].map((slot) => (
                  <button
                    key={slot}
                    type="button"
                    onClick={() => setApproxTime(slot)}
                    style={{
                      padding: "6px 12px",
                      borderRadius: 999,
                      border: `1px solid ${approxTime === slot ? "#f5c04a" : "var(--border-subtle)"}`,
                      background: approxTime === slot ? "rgb(245 192 74 / 16%)" : "var(--bg-deep)",
                      color: approxTime === slot ? "#ffe08a" : "var(--text-muted)",
                      fontSize: 12,
                      cursor: "pointer",
                    }}
                  >
                    {slot}
                  </button>
                ))}
              </div>
            </BentoTile>

            {/* Bento Tile 3: Description, Photo Upload & Encrypted Verification Proof */}
            <BentoTile span={12} tone="navy" eyebrow="Step 3 · Photo & Ownership Proof" title="Public description & private secret clue">
              <label style={{ display: "grid", gap: 6, fontSize: 13.5, fontWeight: 600 }}>
                Public description (visible on campus board)
                <textarea
                  required
                  minLength={10}
                  maxLength={1200}
                  rows={3}
                  value={description}
                  onChange={(e) => { setDescription(e.target.value); setStep(2); }}
                  placeholder="Share visible characteristics so others can recognize it without revealing secret ownership marks..."
                  style={{ padding: 12, borderRadius: 12, background: "var(--bg-deep)", border: "1px solid var(--border-subtle)", color: "var(--text-primary)", fontSize: 14 }}
                />
              </label>

              <label
                onDragOver={(e) => e.preventDefault()}
                onDrop={handleFileDrop}
                style={{
                  display: "grid",
                  placeItems: "center",
                  gap: 8,
                  padding: 20,
                  borderRadius: 16,
                  border: "1px dashed rgb(245 192 74 / 48%)",
                  background: "rgb(6 18 46 / 68%)",
                  cursor: "pointer",
                  textAlign: "center",
                }}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
                  capture={kind === "found" ? "environment" : undefined}
                  onChange={(e) => {
                    const f = e.target.files?.[0] ?? null;
                    void applySelectedImage(f);
                  }}
                  style={{ display: "none" }}
                />
                {previewUrl ? (
                  <div style={{ display: "grid", gap: 10, width: "100%" }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={previewUrl} alt="Upload preview" style={{ maxHeight: 200, width: "100%", objectFit: "contain", borderRadius: 12 }} />
                    <div style={{ display: "flex", justifyContent: "center", gap: 10 }}>
                      <button type="button" className={styles.buttonSecondary} onClick={(e) => { e.preventDefault(); void cropCenterSquare(); }}>
                        <Crop size={14} /> Crop 1:1
                      </button>
                      <button type="button" className={styles.buttonQuiet} onClick={(e) => { e.preventDefault(); setSelectedFile(null); setCroppedFile(null); }}>
                        <Trash2 size={14} /> Remove
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div style={{ display: "flex", gap: 10, color: "#ffe08a" }}>
                      <ImagePlus size={22} aria-hidden="true" />
                      {kind === "found" && <Camera size={22} aria-hidden="true" />}
                    </div>
                    <span style={{ fontSize: 13.5, fontWeight: 600 }}>Click to attach or drag photo (JPG / PNG / WebP · max 5 MB)</span>
                    <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>EXIF location &amp; camera metadata are stripped cleanly on upload.</span>
                  </>
                )}
              </label>

              <label style={{ display: "grid", gap: 6, fontSize: 13.5, fontWeight: 600 }}>
                <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <LockKeyhole size={15} color="#5eead4" aria-hidden="true" />
                  Private ownership details (AES-256-GCM encrypted, hidden from board)
                </span>
                <textarea
                  required
                  minLength={3}
                  rows={3}
                  value={privateDetails}
                  onChange={(e) => { setPrivateDetails(e.target.value); setStep(2); }}
                  placeholder={`One clue per line:\n${activeCatMeta.verificationPrompts[0]}\n${activeCatMeta.verificationPrompts[1]}`}
                  style={{ padding: 12, borderRadius: 12, background: "var(--bg-deep)", border: "1px solid rgb(45 212 191 / 38%)", color: "var(--text-primary)", fontSize: 13.5 }}
                />
              </label>

              <label style={{ display: "flex", gap: 10, alignItems: "flex-start", fontSize: 12.5, color: "var(--text-muted)", padding: 12, borderRadius: 12, background: "var(--bg-deep)" }}>
                <input type="checkbox" checked={consentAccepted} onChange={(e) => setConsentAccepted(e.target.checked)} required style={{ marginTop: 3 }} />
                <span>
                  I consent under the Campus DPDP Privacy Notice ({DPDP_NOTICE_VERSION}) to store public item descriptors for campus matching and encrypted verification details for ownership checks.
                </span>
              </label>

              {(error || showCatalogError) && (
                <div role="alert" style={{ display: "flex", gap: 8, alignItems: "center", padding: "10px 12px", borderRadius: 12, background: "rgb(244 63 94 / 16%)", border: "1px solid rgb(244 63 94 / 38%)", color: "#fda4af", fontSize: 13 }}>
                  <AlertCircle size={15} aria-hidden="true" /> <span>{error || showCatalogError}</span>
                  {showCatalogError && <button type="button" className={styles.buttonQuiet} onClick={retryCatalog}>Reload options</button>}
                </div>
              )}

              <button type="submit" className={styles.button} disabled={pending || Boolean(showCatalogError)} style={{ justifyContent: "center" }}>
                <ShieldCheck size={16} aria-hidden="true" />
                {pending ? "Saving encrypted report..." : user ? `Submit ${kind} report` : "Sign in to submit report"}
              </button>
            </BentoTile>
          </div>

          {/* Right sticky sidebar: Live Your Report Bento Preview + Possible Found Matches */}
          <aside style={{ display: "grid", gap: 18, minWidth: 0, position: "sticky", top: 94 }}>
            <BentoTile span={12} tone="gold" eyebrow="Your report" title={title.trim() || "Untitled campus report"}>
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={previewUrl || activeCatMeta.illustrationUrl}
                  alt={category}
                  width={76}
                  height={56}
                  style={{ width: 76, height: 56, borderRadius: 14, objectFit: "cover", border: "1px solid rgb(26 18 4 / 20%)" }}
                />
                <div style={{ fontSize: 13 }}>
                  <div style={{ fontWeight: 720 }}>{category}{subType ? ` · ${subType}` : ""}</div>
                  <div>{building}{spot ? ` · ${spot}` : ""}</div>
                  <div style={{ fontSize: 12, opacity: 0.85 }}>{occurredDate} · {color || "Color optional"}</div>
                </div>
              </div>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 12, fontWeight: 700, borderTop: "1px solid rgb(26 18 4 / 14%)", paddingTop: 10 }}>
                <span>Completion readiness</span>
                <span>{progressRatio}%</span>
              </div>
            </BentoTile>

            <BentoTile
              span={12}
              tone="raised"
              eyebrow="Live matcher"
              title={<span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}><Sparkles size={16} color="#ffe08a" aria-hidden="true" /> {kind === "lost" ? "Possible Found Matches" : "Related Lost Reports"}</span>}
              subtitle="Updates automatically as you type so you can claim a matching item right away."
            >
              {loadingMatches ? (
                <div style={{ display: "grid", gap: 10 }}>
                  <div className="campus-skeleton" style={{ height: 68 }} />
                  <div className="campus-skeleton" style={{ height: 68 }} />
                  <div className="campus-skeleton" style={{ height: 68 }} />
                </div>
              ) : liveMatches.length ? (
                <div style={{ display: "grid", gap: 10 }}>
                  {liveMatches.map((m) => (
                    <Link
                      key={m.item.id}
                      href={`/items/${m.item.id}`}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 10,
                        padding: 12,
                        borderRadius: 16,
                        background: "var(--bg-deep)",
                        border: "1px solid rgb(245 192 74 / 36%)",
                        color: "var(--text-primary)",
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ display: "flex", gap: 6, alignItems: "center", marginBottom: 3 }}>
                          <span style={{ fontSize: 11.5, color: "#ffe08a", fontWeight: 700 }}>{m.item.referenceCode}</span>
                          <StatusChip status={m.item.kind} />
                        </div>
                        <div style={{ fontSize: 14, fontWeight: 660 }}>{m.item.title}</div>
                        <div style={{ fontSize: 12, color: "var(--text-muted)" }}>{m.item.building} · {m.reasons.slice(0, 2).join(" · ")}</div>
                      </div>
                      <ScoreRing score={m.score} size={50} strokeWidth={5} />
                    </Link>
                  ))}
                </div>
              ) : (
                <p style={{ margin: 0, fontSize: 12.5, color: "var(--text-muted)" }}>Start entering the item title to check existing campus reports.</p>
              )}
            </BentoTile>
          </aside>
        </form>
      </div>

      <style>{`
        @media (max-width: 960px) {
          .campus-report-grid { grid-template-columns: 1fr !important; }
          .campus-report-grid > aside { position: static !important; }
        }
      `}</style>
    </div>
  );
}
