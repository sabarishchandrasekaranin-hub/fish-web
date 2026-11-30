"use client";

import { useEffect, useMemo, useRef, useState, type DragEvent, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import {
  AlertCircle,
  ArrowRight,
  Building2,
  Camera,
  CheckCircle2,
  Crop,
  ImagePlus,
  LockKeyhole,
  PackageSearch,
  ShieldCheck,
  Sparkles,
  Trash2,
} from "lucide-react";
import { CAMPUS_BUILDINGS, isDeskOpenNow } from "@/lib/campus/buildings";
import { getCategoryMeta, suggestCategoryFromText } from "@/lib/campus/categories";
import { DPDP_NOTICE_VERSION, campusLocations, itemCategories, type FinderMode, type ItemKind, type PublicItem, type SafeUser } from "@/lib/campus/types";
import { useCampusCatalog } from "@/components/sites/campus-lost-found/useCampusCatalog";
import { useToast } from "@/components/ui/ToastProvider";
import { PageHeader, SpotlightCard, WorkflowStepper } from "@/components/ui/CampusUI";
import styles from "@/components/sites/campus-lost-found/Campus.module.css";

interface PreviewMatch { item: PublicItem; score: number; reasons: string[] }

function localToday(): string {
  const today = new Date();
  return new Date(today.getTime() - today.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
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
  const [brand, setBrand] = useState("");
  const [color, setColor] = useState("");
  const [building, setBuilding] = useState<string>(() => searchParams.get("building") || "Main Library");
  const [spot, setSpot] = useState("");
  const [occurredDate, setOccurredDate] = useState(localToday());
  const [approxTime, setApproxTime] = useState("Afternoon (12:00–17:00)");
  const [description, setDescription] = useState("");
  const [condition, setCondition] = useState("Good");
  const [finderMode, setFinderMode] = useState<FinderMode>("handed_desk");
  const [privateDetails, setPrivateDetails] = useState("");
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [croppedFile, setCroppedFile] = useState<File | null>(null);
  const [liveMatches, setLiveMatches] = useState<PreviewMatch[]>([]);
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

  // Autosave draft
  useEffect(() => {
    if (!draftReady || createdItem) return;
    try {
      localStorage.setItem(draftKey, JSON.stringify({ title, category, brand, color, building, spot, description, occurredDate, approxTime, condition, finderMode }));
    } catch {
      // Storage unavailable
    }
  }, [approxTime, brand, building, category, color, condition, createdItem, description, draftKey, draftReady, finderMode, occurredDate, spot, title]);

  // Auto-suggest category on Found report title changes
  const suggestedCat = useMemo(() => suggestCategoryFromText(`${title} ${description}`), [description, title]);

  // Debounced live possible matches on Lost reports
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      if (title.trim().length < 3) {
        setLiveMatches([]);
        return;
      }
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
        .catch(() => undefined);
    }, 320);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [building, category, description, kind, title]);

  async function encodeCanvasBlob(canvas: HTMLCanvasElement, quality = 0.86): Promise<{ blob: Blob; ext: "webp" | "jpg" } | null> {
    const webpBlob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", quality));
    if (webpBlob && webpBlob.type === "image/webp") {
      return { blob: webpBlob, ext: "webp" };
    }
    const jpegBlob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    return jpegBlob ? { blob: jpegBlob, ext: "jpg" } : null;
  }

  async function decodeImageSource(file: File): Promise<{ width: number; height: number; draw: (ctx: CanvasRenderingContext2D, sx: number, sy: number, sw: number, sh: number, dw: number, dh: number) => void; release: () => void }> {
    if (typeof createImageBitmap === "function") {
      try {
        const bitmap = await createImageBitmap(file);
        return {
          width: bitmap.width,
          height: bitmap.height,
          draw: (ctx, sx, sy, sw, sh, dw, dh) => ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, dw, dh),
          release: () => bitmap.close?.(),
        };
      } catch {
        // Fallback to HTMLImageElement decoding for browsers where createImageBitmap rejects specific formats
      }
    }
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error("Image decode failed"));
        image.src = url;
      });
      return {
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        draw: (ctx, sx, sy, sw, sh, dw, dh) => ctx.drawImage(img, sx, sy, sw, sh, 0, 0, dw, dh),
        release: () => URL.revokeObjectURL(url),
      };
    } catch (err) {
      URL.revokeObjectURL(url);
      throw err;
    }
  }

  async function prepareUploadImage(file: File): Promise<File> {
    const isHeic = /heic|heif/i.test(file.type) || /\.(heic|heif)$/i.test(file.name);
    if (!isHeic && file.size <= 2_800_000) return file;
    try {
      const source = await decodeImageSource(file);
      try {
        const maxSide = 1600;
        const scale = Math.min(1, maxSide / Math.max(source.width, source.height, 1));
        const targetW = Math.max(1, Math.round(source.width * scale));
        const targetH = Math.max(1, Math.round(source.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext("2d");
        if (!ctx) return file;
        source.draw(ctx, 0, 0, source.width, source.height, targetW, targetH);
        const encoded = await encodeCanvasBlob(canvas, 0.84);
        if (!encoded) return file;
        return new File([encoded.blob], `upload.${encoded.ext}`, { type: encoded.blob.type });
      } finally {
        source.release();
      }
    } catch {
      return file;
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
        const encoded = await encodeCanvasBlob(canvas, 0.88);
        if (encoded) {
          setCroppedFile(new File([encoded.blob], `cropped.${encoded.ext}`, { type: encoded.blob.type }));
          pushToast("Image cropped", "Square 1:1 preview crop applied cleanly.", "success");
        }
      } finally {
        source.release();
      }
    } catch {
      pushToast("Crop failed", "Could not crop image in this browser.", "error");
    }
  }

  function handleFileDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    const dropped = event.dataTransfer.files?.[0];
    if (dropped && (["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"].includes(dropped.type) || /\.(jpe?g|png|webp|heic|heif)$/i.test(dropped.name))) {
      setSelectedFile(dropped);
      setCroppedFile(null);
    }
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
    if (finderMode && kind === "found") fd.set("finderMode", finderMode);
    fd.set("privateDetails", JSON.stringify(facts));
    fd.set("consentAccepted", String(consentAccepted));
    if (activeFile) {
      const normalizedFile = await prepareUploadImage(activeFile);
      fd.set("image", normalizedFile);
    }

    try {
      const response = await fetch("/api/items", { method: "POST", body: fd });
      const data = (await response.json()) as { error?: string; item?: PublicItem; possibleMatchCount?: number };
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

  if (createdItem) {
    return (
      <div className={styles.pageSurface}>
        <div className={styles.contentShell}>
          <SpotlightCard style={{ padding: "36px 28px", maxWidth: 680, margin: "0 auto", textAlign: "center" }}>
            <div style={{ display: "inline-flex", padding: 14, borderRadius: 20, background: "rgb(45 212 191 / 16%)", color: "#2dd4bf", marginBottom: 16 }}>
              <CheckCircle2 size={38} aria-hidden="true" />
            </div>
            <h1 style={{ margin: 0, fontSize: 32, fontWeight: 700 }}>Report Published</h1>
            <p style={{ margin: "10px auto 20px", maxWidth: "46ch", color: "var(--text-muted)", fontSize: 15 }}>
              Your {createdItem.kind} report is recorded under reference code <strong style={{ color: "#bee6fc" }}>{createdItem.referenceCode}</strong>.
              {kind === "found" && finderMode === "dropoff_code" && ` Present this drop-off reference or QR code at ${buildingMeta?.deskName ?? `${createdItem.building}’s campus desk`}.`}
            </p>
            <div style={{ display: "flex", justifyContent: "center", gap: 18, alignItems: "center", padding: 18, borderRadius: 16, background: "var(--bg-deep)", border: "1px solid var(--border-subtle)", marginBottom: 24 }}>
              <QRCodeSVG
                value={new URL(`/track/${createdItem.referenceCode}`, window.location.origin).href}
                size={96}
                marginSize={4}
                title={`Track report ${createdItem.referenceCode}`}
                style={{ flexShrink: 0, borderRadius: 8 }}
              />
              <div style={{ textAlign: "left" }}>
                <div style={{ fontSize: 12, color: "var(--text-muted)" }}>Reference Number</div>
                <div style={{ fontSize: 22, fontWeight: 740, color: "#3ab3f8", letterSpacing: "0.02em" }}>{createdItem.referenceCode}</div>
                <div style={{ fontSize: 12.5, color: "var(--text-muted)", marginTop: 4 }}>{createdItem.building} · {createdItem.category}</div>
              </div>
            </div>
            <div style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" }}>
              <Link className={styles.button} href={`/track/${createdItem.referenceCode}`}>Track status <ArrowRight size={15} /></Link>
              <Link className={styles.buttonSecondary} href={`/items/${createdItem.id}`}>Open listing</Link>
              <Link className={styles.buttonQuiet} href="/dashboard">Go to My Dashboard</Link>
            </div>
          </SpotlightCard>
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
            ? "Describe what went missing, see live possible matches immediately, and seal an encrypted ownership clue."
            : "Log how the item is held so the rightful owner can verify private details and collect safely."}
        />

        <div style={{ marginBottom: 24 }}>
          <WorkflowStepper steps={["1. Category & Item", "2. Building & Time", "3. Photo & Proof"]} currentIndex={step} />
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.35fr) minmax(0, 0.85fr)", gap: 24, alignItems: "start" }} className="campus-report-grid">
          <SpotlightCard style={{ padding: 26 }}>
            <form onSubmit={submitReport} style={{ display: "grid", gap: 20 }}>
              {/* Found 3-Mode Handover Selector */}
              {kind === "found" && (
                <div>
                  <div style={{ fontSize: 13, fontWeight: 650, marginBottom: 10, color: "var(--text-primary)" }}>How is this item handled right now?</div>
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
                            borderRadius: 14,
                            textAlign: "left",
                            border: `1px solid ${active ? "#2dd4bf" : "var(--border-subtle)"}`,
                            background: active ? "rgb(45 212 191 / 14%)" : "var(--bg-deep)",
                            cursor: "pointer",
                          }}
                        >
                          <div style={{ fontSize: 13.5, fontWeight: 650, color: active ? "#2dd4bf" : "var(--text-primary)" }}>{label}</div>
                          <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 4 }}>{hint}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Step 1: Title & Visual Category Cards */}
              <div style={{ display: "grid", gap: 14 }}>
                <label style={{ display: "grid", gap: 6, fontSize: 13.5, fontWeight: 600 }}>
                  Item title
                  <input
                    required
                    minLength={2}
                    maxLength={100}
                    value={title}
                    onChange={(e) => { setTitle(e.target.value); setStep(0); }}
                    placeholder={kind === "lost" ? "e.g., Space Gray MacBook Air 13-inch Sleeve" : "e.g., Navy Zip Wallet found near food court"}
                    style={{ minHeight: 44, padding: "0 14px", borderRadius: 12, background: "var(--bg-deep)", border: "1px solid var(--border-subtle)", color: "var(--text-primary)", fontSize: 14 }}
                  />
                </label>

                {suggestedCat && suggestedCat !== category && categoryOptions.includes(suggestedCat) && (
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "8px 12px", borderRadius: 12, background: "rgb(58 179 248 / 12%)", border: "1px solid rgb(58 179 248 / 30%)", fontSize: 12.5 }}>
                    <span><Sparkles size={13} style={{ display: "inline", marginRight: 6 }} /> Suggested category: <strong>{suggestedCat}</strong></span>
                    <button type="button" onClick={() => setCategory(suggestedCat)} style={{ background: "#3ab3f8", color: "#060b1f", border: 0, borderRadius: 8, padding: "4px 10px", fontSize: 12, fontWeight: 650, cursor: "pointer" }}>Apply</button>
                  </div>
                )}

                <div>
                  <div style={{ fontSize: 13.5, fontWeight: 600, marginBottom: 8 }}>Select category</div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(132px, 1fr))", gap: 8 }}>
                    {categoryOptions.map((name) => {
                      const { color } = getCategoryMeta(name);
                      const active = category === name;
                      return (
                        <button
                          key={name}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setCategory(name)}
                          style={{
                            padding: "9px 11px",
                            borderRadius: 12,
                            textAlign: "left",
                            fontSize: 12.5,
                            fontWeight: 600,
                            border: `1px solid ${active ? color : "var(--border-subtle)"}`,
                            background: active ? `${color}24` : "var(--bg-deep)",
                            color: active ? "#fff" : "var(--text-muted)",
                            cursor: "pointer",
                          }}
                        >
                          {name}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="campus-report-two-col" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: 12 }}>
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

              {/* Step 2: Campus Building & Quick Time Chips */}
              <div style={{ display: "grid", gap: 12, paddingTop: 14, borderTop: "1px solid var(--border-subtle)" }}>
                <div className="campus-report-two-col" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: 12 }}>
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
                  <div style={{ padding: 12, borderRadius: 12, background: "var(--bg-deep)", border: "1px solid var(--border-subtle)", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, fontSize: 12.5 }}>
                    <span><Building2 size={13} style={{ display: "inline", marginRight: 6 }} /> Nearest desk: <strong>{buildingMeta.deskName}</strong> ({buildingMeta.deskLocation})</span>
                    <span style={{ color: deskOpen ? "#2dd4bf" : "#f8858d", fontWeight: 650 }}>{deskOpen ? "Open now" : "After-hours"} · {buildingMeta.hoursLabel}</span>
                  </div>
                )}

                <div className="campus-report-two-col" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: 12 }}>
                  <label style={{ display: "grid", gap: 6, fontSize: 13, minWidth: 0 }}>
                    Date {kind === "lost" ? "lost" : "found"}
                    <input type="date" required max={localToday()} value={occurredDate} onChange={(e) => setOccurredDate(e.target.value)} style={{ width: "100%", minWidth: 0, boxSizing: "border-box", minHeight: 40, padding: "0 12px", borderRadius: 10, background: "var(--bg-deep)", border: "1px solid var(--border-subtle)", color: "var(--text-primary)" }} />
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
                        border: `1px solid ${approxTime === slot ? "#3ab3f8" : "var(--border-subtle)"}`,
                        background: approxTime === slot ? "rgb(58 179 248 / 18%)" : "var(--bg-deep)",
                        color: approxTime === slot ? "#fff" : "var(--text-muted)",
                        fontSize: 12,
                        cursor: "pointer",
                      }}
                    >
                      {slot}
                    </button>
                  ))}
                </div>
              </div>

              {/* Step 3: Public description + Photo dropzone + Encrypted private detail */}
              <div style={{ display: "grid", gap: 14, paddingTop: 14, borderTop: "1px solid var(--border-subtle)" }}>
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
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      fileInputRef.current?.click();
                    }
                  }}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={handleFileDrop}
                  style={{
                    display: "grid",
                    placeItems: "center",
                    gap: 8,
                    padding: 20,
                    borderRadius: 14,
                    border: "1px dashed rgb(58 179 248 / 45%)",
                    background: "rgb(6 11 31 / 60%)",
                    cursor: "pointer",
                    textAlign: "center",
                  }}
                >
                  <input
                    ref={fileInputRef}
                    aria-label="Upload item photograph"
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
                    capture={kind === "found" ? "environment" : undefined}
                    onChange={(e) => {
                      const f = e.target.files?.[0] ?? null;
                      setSelectedFile(f);
                      setCroppedFile(null);
                    }}
                    style={{ display: "none" }}
                  />
                  {previewUrl ? (
                    <div style={{ display: "grid", gap: 10, width: "100%" }}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={previewUrl} alt="Upload preview" style={{ maxHeight: 200, width: "100%", objectFit: "contain", borderRadius: 10 }} />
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
                      <div style={{ display: "flex", gap: 10, color: "#3ab3f8" }}>
                        <ImagePlus size={22} aria-hidden="true" />
                        {kind === "found" && <Camera size={22} aria-hidden="true" />}
                      </div>
                      <span style={{ fontSize: 13.5, fontWeight: 600 }}>Click to attach or drag photo (JPG / PNG / WebP · max 5 MB)</span>
                      <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>EXIF location & camera metadata are stripped cleanly on upload.</span>
                    </>
                  )}
                </label>

                <label style={{ display: "grid", gap: 6, fontSize: 13.5, fontWeight: 600 }}>
                  <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <LockKeyhole size={15} color="#2dd4bf" aria-hidden="true" />
                    Private ownership details (AES-256-GCM encrypted, hidden from board)
                  </span>
                  <textarea
                    required
                    minLength={3}
                    rows={3}
                    value={privateDetails}
                    onChange={(e) => { setPrivateDetails(e.target.value); setStep(2); }}
                    placeholder={`One clue per line:\n${getCategoryMeta(category).verificationPrompts[0]}\n${getCategoryMeta(category).verificationPrompts[1]}`}
                    style={{ padding: 12, borderRadius: 12, background: "var(--bg-deep)", border: "1px solid rgb(45 212 191 / 35%)", color: "var(--text-primary)", fontSize: 13.5 }}
                  />
                </label>

                <label style={{ display: "flex", gap: 10, alignItems: "flex-start", fontSize: 12.5, color: "var(--text-muted)", padding: 12, borderRadius: 12, background: "var(--bg-deep)" }}>
                  <input type="checkbox" checked={consentAccepted} onChange={(e) => setConsentAccepted(e.target.checked)} required style={{ marginTop: 3 }} />
                  <span>
                    I consent under the Campus DPDP Privacy Notice ({DPDP_NOTICE_VERSION}) to store public item descriptors for campus matching and encrypted verification details for ownership checks.
                  </span>
                </label>
              </div>

              {(error || showCatalogError) && (
                <div role="alert" style={{ display: "flex", gap: 8, alignItems: "center", padding: "10px 12px", borderRadius: 12, background: "rgb(248 133 141 / 14%)", border: "1px solid rgb(248 133 141 / 35%)", color: "#f8858d", fontSize: 13 }}>
                  <AlertCircle size={15} aria-hidden="true" /> <span>{error || showCatalogError}</span>
                  {showCatalogError && <button type="button" className={styles.buttonQuiet} onClick={retryCatalog}>Reload options</button>}
                </div>
              )}

              <button type="submit" className={styles.button} disabled={pending || Boolean(showCatalogError)} style={{ justifyContent: "center" }}>
                <ShieldCheck size={16} aria-hidden="true" />
                {pending ? "Saving encrypted report..." : user ? `Submit ${kind} report` : "Sign in to submit report"}
              </button>
            </form>
          </SpotlightCard>

          {/* Right sidebar: Live Possible Matches + Preview */}
          <aside style={{ display: "grid", gap: 18 }}>
            <SpotlightCard style={{ padding: 20 }}>
              <h2 style={{ margin: "0 0 8px", fontSize: 16.5, fontWeight: 670, display: "flex", alignItems: "center", gap: 8 }}>
                <Sparkles size={16} color="#8a6fd7" aria-hidden="true" />
                {kind === "lost" ? "Possible Found Matches" : "Related Lost Reports"}
              </h2>
              <p style={{ margin: "0 0 14px", fontSize: 12.5, color: "var(--text-muted)" }}>
                Updates automatically while you type so you can claim an already-reported item immediately.
              </p>
              {liveMatches.length ? (
                <div style={{ display: "grid", gap: 10 }}>
                  {liveMatches.map((m) => (
                    <Link
                      key={m.item.id}
                      href={`/items/${m.item.id}`}
                      style={{
                        display: "grid",
                        gap: 4,
                        padding: 12,
                        borderRadius: 12,
                        background: "var(--bg-deep)",
                        border: "1px solid rgb(138 111 215 / 35%)",
                        color: "var(--text-primary)",
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5 }}>
                        <span style={{ color: "#bee6fc", fontWeight: 650 }}>{m.item.referenceCode}</span>
                        <span style={{ color: "#2dd4bf", fontWeight: 700 }}>{m.score}% overlap</span>
                      </div>
                      <div style={{ fontSize: 14, fontWeight: 630 }}>{m.item.title}</div>
                      <div style={{ fontSize: 12, color: "var(--text-muted)" }}>{m.item.building} · {m.reasons.slice(0, 2).join(" · ")}</div>
                    </Link>
                  ))}
                </div>
              ) : (
                <p style={{ margin: 0, fontSize: 12.5, color: "var(--text-muted)" }}>Start entering the item title to check existing campus reports.</p>
              )}
            </SpotlightCard>
          </aside>
        </div>
      </div>

      <style>{`
        @media (max-width: 960px) {
          .campus-report-grid { grid-template-columns: 1fr !important; }
        }
        @media (max-width: 600px) {
          .campus-report-two-col { grid-template-columns: 1fr !important; }
        }
      `}</style>
    </div>
  );
}
