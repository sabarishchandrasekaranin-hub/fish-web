"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, Building2, Clock, Compass, Layers, MapPin, Phone, Sparkles } from "lucide-react";
import { MAP_CAMPUS_CENTER, MAP_TILE_POLICY, type CampusBuildingConfig } from "@/lib/campus/buildings";
import type { PublicItem } from "@/lib/campus/types";
import { PageHeader, SpotlightCard, StatusChip } from "@/components/ui/CampusUI";
import styles from "@/components/sites/campus-lost-found/Campus.module.css";

export interface MapBuildingEntry extends CampusBuildingConfig {
  openNow: boolean;
  lostCount: number;
  foundCount: number;
  totalCount: number;
  items: PublicItem[];
}

export function CampusMapExplorer({
  embedded = false,
  itemQuery = "",
  selectedBuildingFilter = "",
  onSelectBuildingName,
}: {
  embedded?: boolean;
  itemQuery?: string;
  selectedBuildingFilter?: string;
  onSelectBuildingName?: (name: string) => void;
}) {
  const mapHostRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<import("maplibre-gl").Map | null>(null);
  const [buildings, setBuildings] = useState<MapBuildingEntry[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [showHeatmap, setShowHeatmap] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [lastRequest, setLastRequest] = useState<{ key: string; error: string } | null>(null);
  const [mapUnavailable, setMapUnavailable] = useState(false);
  const requestKey = `${attempt}:${itemQuery}`;
  const loading = lastRequest?.key !== requestKey;
  const loadError = !loading ? lastRequest?.error : "";

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/map${itemQuery ? `?${itemQuery}` : ""}`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const data = (await response.json()) as { buildings?: MapBuildingEntry[]; error?: string };
        if (!response.ok || !Array.isArray(data.buildings)) {
          throw new Error(data.error ?? "Campus map data could not be loaded.");
        }
        return { buildings: data.buildings };
      })
      .then((data) => {
        if (!controller.signal.aborted) {
          setBuildings(data.buildings);
          setLastRequest({ key: requestKey, error: "" });
        }
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setLastRequest({ key: requestKey, error: error instanceof Error ? error.message : "Campus map data could not be loaded." });
        }
      });
    return () => controller.abort();
  }, [itemQuery, requestKey]);

  const focusedBuilding = useMemo(
    () => buildings.find((entry) => entry.name === selectedBuildingFilter)
      ?? buildings.find((entry) => entry.id === selectedId),
    [buildings, selectedBuildingFilter, selectedId],
  );
  const selectedBuilding = focusedBuilding ?? buildings[0];

  const selectFromMap = useEffectEvent((id: string, name: string) => {
    setSelectedId(id);
    onSelectBuildingName?.(name);
  });

  const focusMap = useEffectEvent((map: import("maplibre-gl").Map, immediate = false) => {
    if (!focusedBuilding) return;
    const reduceMotion = document.documentElement.dataset.reduceMotion === "true" || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const camera = { center: focusedBuilding.center, zoom: 17.2, pitch: 28 };
    if (immediate || reduceMotion) map.jumpTo(camera);
    else map.flyTo({ ...camera, duration: 720 });
  });

  const updateHeatOverlay = useEffectEvent((map: import("maplibre-gl").Map) => {
    if (map.getLayer("heat-glow")) {
      map.setLayoutProperty("heat-glow", "visibility", showHeatmap ? "visible" : "none");
    }
  });

  useEffect(() => {
    if (mapInstanceRef.current) focusMap(mapInstanceRef.current);
  }, [focusedBuilding]);

  useEffect(() => {
    if (mapInstanceRef.current) updateHeatOverlay(mapInstanceRef.current);
  }, [showHeatmap]);

  useEffect(() => {
    const host = mapHostRef.current;
    if (!host || !buildings.length) return;
    let cancelled = false;
    let map: import("maplibre-gl").Map | null = null;

    void import("maplibre-gl").then((mod) => {
      if (cancelled || !mapHostRef.current) return;
      const maplibregl = (mod as unknown as { default?: typeof import("maplibre-gl") }).default ?? mod;
      maplibregl.setWorkerUrl("/vendor/maplibre-gl-worker.mjs");

      const buildingFeatures = buildings.map((b) => ({
        type: "Feature" as const,
        properties: {
          id: b.id,
          name: b.name,
          code: b.shortCode,
          totalCount: b.totalCount,
          lostCount: b.lostCount,
          foundCount: b.foundCount,
        },
        geometry: {
          type: "Polygon" as const,
          coordinates: [b.polygon],
        },
      }));

      const pointFeatures = buildings.flatMap((b) =>
        b.totalCount > 0
          ? Array.from({ length: Math.min(b.totalCount, 12) }, (_, idx) => ({
              type: "Feature" as const,
              properties: {
                id: b.id,
                name: b.name,
                weight: 1 + (b.totalCount * 0.25),
              },
              geometry: {
                type: "Point" as const,
                coordinates: [
                  b.center[0] + ((idx % 3) - 1) * 0.00018,
                  b.center[1] + (Math.floor(idx / 3) - 1) * 0.00014,
                ],
              },
            }))
          : [
              {
                type: "Feature" as const,
                properties: { id: b.id, name: b.name, weight: 0.3 },
                geometry: { type: "Point" as const, coordinates: b.center },
              },
            ],
      );

      const labelPoints = buildings.map((b) => ({
        type: "Feature" as const,
        properties: { id: b.id, name: b.name, label: `${b.shortCode} (${b.totalCount})`, total: b.totalCount },
        geometry: { type: "Point" as const, coordinates: b.center },
      }));

      const styleSpec: import("maplibre-gl").StyleSpecification = {
        version: 8,
        sources: {
          campusQuad: {
            type: "geojson",
            data: {
              type: "Feature",
              properties: {},
              geometry: {
                type: "Polygon",
                coordinates: [[
                  [-122.1754, 37.4242],
                  [-122.1662, 37.4242],
                  [-122.1662, 37.4310],
                  [-122.1754, 37.4310],
                  [-122.1754, 37.4242],
                ]],
              },
            },
          },
          campusWalkways: {
            type: "geojson",
            data: {
              type: "FeatureCollection",
              features: [
                {
                  type: "Feature",
                  properties: {},
                  geometry: { type: "LineString", coordinates: [[-122.1742, 37.4272], [-122.1676, 37.4272]] },
                },
                {
                  type: "Feature",
                  properties: {},
                  geometry: { type: "LineString", coordinates: [[-122.1704, 37.4248], [-122.1704, 37.4304]] },
                },
              ],
            },
          },
          buildings: {
            type: "geojson",
            data: { type: "FeatureCollection", features: buildingFeatures },
          },
          clusters: {
            type: "geojson",
            data: { type: "FeatureCollection", features: pointFeatures },
            cluster: true,
            clusterMaxZoom: 16,
            clusterRadius: 42,
          },
          labels: {
            type: "geojson",
            data: { type: "FeatureCollection", features: labelPoints },
          },
        },
        layers: [
          {
            id: "bg-deep",
            type: "background",
            paint: { "background-color": "#060b1f" },
          },
          {
            id: "quad-lawn",
            type: "fill",
            source: "campusQuad",
            paint: { "fill-color": "#0b1433", "fill-opacity": 0.92 },
          },
          {
            id: "walkways",
            type: "line",
            source: "campusWalkways",
            paint: { "line-color": "#1d3566", "line-width": 4, "line-dasharray": [2, 1] },
          },
          {
            id: "building-fill",
            type: "fill",
            source: "buildings",
            paint: {
              "fill-color": [
                "case",
                [">", ["get", "totalCount"], 4],
                "#243b7a",
                "#152452",
              ],
              "fill-opacity": 0.9,
            },
          },
          {
            id: "building-outline",
            type: "line",
            source: "buildings",
            paint: { "line-color": "#3ab3f8", "line-width": 1.6, "line-opacity": 0.68 },
          },
          {
            id: "heat-glow",
            type: "circle",
            source: "labels",
            paint: {
              "circle-radius": ["interpolate", ["linear"], ["get", "total"], 0, 14, 6, 44],
              "circle-color": "#f8858d",
              "circle-opacity": 0.24,
              "circle-blur": 0.9,
            },
          },
          {
            id: "clusters-circle",
            type: "circle",
            source: "clusters",
            filter: ["has", "point_count"],
            paint: {
              "circle-color": ["step", ["get", "point_count"], "#3ab3f8", 4, "#8a6fd7", 8, "#f8858d"],
              "circle-radius": ["step", ["get", "point_count"], 16, 4, 21, 8, 26],
              "circle-stroke-width": 2,
              "circle-stroke-color": "#eaf1ff",
            },
          },
          {
            id: "cluster-count",
            type: "circle",
            source: "labels",
            paint: {
              "circle-radius": 8,
              "circle-color": "#2dd4bf",
              "circle-stroke-width": 2,
              "circle-stroke-color": "#060b1f",
            },
          },
        ],
      };

      const externalStyle = process.env.NEXT_PUBLIC_MAP_STYLE_URL;
      const instance = new maplibregl.Map({
        container: host,
        style: externalStyle || styleSpec,
        center: MAP_CAMPUS_CENTER,
        zoom: 15.65,
        pitch: 24,
        attributionControl: false,
        canvasContextAttributes: { antialias: true, preserveDrawingBuffer: true },
      });

      instance.addControl(new maplibregl.NavigationControl({ showCompass: true }), "top-right");
      instance.once("load", () => {
        if (externalStyle) {
          for (const [id, source] of Object.entries(styleSpec.sources)) {
            if (!instance.getSource(id)) instance.addSource(id, source);
          }
          for (const layer of styleSpec.layers) {
            if (layer.id !== "bg-deep" && !instance.getLayer(layer.id)) instance.addLayer(layer);
          }
        }
        updateHeatOverlay(instance);
      });

      instance.on("click", "building-fill", (e) => {
        const feat = e.features?.[0];
        const bid = feat?.properties?.id as string | undefined;
        const bName = feat?.properties?.name as string | undefined;
        if (bid && bName) selectFromMap(bid, bName);
      });

      instance.on("mouseenter", "building-fill", () => {
        instance.getCanvas().style.cursor = "pointer";
      });
      instance.on("mouseleave", "building-fill", () => {
        instance.getCanvas().style.cursor = "";
      });

      map = instance;
      mapInstanceRef.current = instance;
      focusMap(instance, true);
      setMapUnavailable(false);
    }).catch(() => {
      if (!cancelled) setMapUnavailable(true);
    });

    return () => {
      cancelled = true;
      map?.remove();
      mapInstanceRef.current = null;
    };
  }, [buildings]);

  function selectBuilding(b: MapBuildingEntry) {
    setSelectedId(b.id);
    onSelectBuildingName?.(b.name);
  }

  return (
    <div style={{ display: "grid", gap: 20 }}>
      {!embedded && (
        <PageHeader
          breadcrumbs={[{ label: "Home", href: "/" }, { label: "Campus Map" }]}
          eyebrow={<><Compass size={13} aria-hidden="true" /> Live Campus Spatial Map</>}
          title="Explore lost & found across campus."
          subtitle="Click any campus building polygon or hotspot pin to inspect open reports, check security desk hours, and view pickup instructions."
          actions={
            <button
              type="button"
              onClick={() => setShowHeatmap((v) => !v)}
              className={styles.buttonSecondary}
              aria-pressed={showHeatmap}
            >
              <Layers size={15} aria-hidden="true" /> {showHeatmap ? "Hide heat overlay" : "Show heat overlay"}
            </button>
          }
        />
      )}

      {/* Keyboard-accessible building filter strip */}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }} role="group" aria-label="Campus buildings">
        {buildings.map((b) => {
          const active = selectedBuilding?.id === b.id;
          return (
            <button
              key={b.id}
              type="button"
              aria-pressed={active}
              onClick={() => selectBuilding(b)}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 7,
                padding: "7px 12px",
                borderRadius: 999,
                border: `1px solid ${active ? "#3ab3f8" : "var(--border-subtle)"}`,
                background: active ? "rgb(58 179 248 / 18%)" : "rgb(17 28 64 / 72%)",
                color: active ? "#ffffff" : "var(--text-muted)",
                fontSize: 12.5,
                fontWeight: 620,
                cursor: "pointer",
              }}
            >
              <Building2 size={13} color={active ? "#3ab3f8" : "#9fb0d0"} aria-hidden="true" />
              <span>{b.name}</span>
              <span style={{ padding: "1px 6px", borderRadius: 999, background: "rgb(255 255 255 / 10%)", fontSize: 11 }}>{b.totalCount}</span>
            </button>
          );
        })}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.45fr) minmax(300px, 1fr)", gap: 20, alignItems: "start" }} className="campus-map-grid">
        <div
          style={{
            position: "relative",
            minHeight: embedded ? 400 : 520,
            borderRadius: 20,
            overflow: "hidden",
            border: "1px solid var(--border-subtle)",
            background: "var(--surface-card)",
          }}
        >
          <div ref={mapHostRef} style={{ width: "100%", height: embedded ? 400 : 520 }} aria-label="Interactive MapLibre GL Campus Map" />
          {mapUnavailable && <p className={styles.mapUnavailable} role="status">The interactive map is unavailable in this browser. Use the building buttons to view reports.</p>}
          <div
            style={{
              position: "absolute",
              left: 14,
              bottom: 14,
              padding: "6px 11px",
              borderRadius: 999,
              background: "rgb(6 11 31 / 84%)",
              border: "1px solid var(--border-subtle)",
              fontSize: 11,
              color: "var(--text-muted)",
            }}
          >
            {MAP_TILE_POLICY.attribution} · {buildings.reduce((s, b) => s + b.totalCount, 0)} open items mapped
          </div>
        </div>

        <SpotlightCard style={{ padding: 20 }} data-lenis-prevent>
          {loading ? (
            <p role="status" style={{ color: "var(--text-muted)", margin: 0 }}>Loading campus desk schedules and hotspot density...</p>
          ) : loadError ? (
            <div role="alert">
              <p style={{ color: "var(--text-muted)", margin: "0 0 10px" }}>{loadError}</p>
              <button type="button" className={styles.buttonSecondary} onClick={() => setAttempt((current) => current + 1)}>Try again</button>
            </div>
          ) : selectedBuilding ? (
            <div style={{ display: "grid", gap: 16 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
                <div>
                  <div style={{ fontSize: 11.5, fontWeight: 700, letterSpacing: "0.08em", color: "var(--accent-azure)", textTransform: "uppercase" }}>
                    {selectedBuilding.shortCode} · {selectedBuilding.deskName}
                  </div>
                  <h2 style={{ margin: "4px 0 0", fontSize: 21, fontWeight: 680, color: "var(--text-primary)" }}>
                    {selectedBuilding.name}
                  </h2>
                </div>
                <span
                  style={{
                    padding: "4px 10px",
                    borderRadius: 999,
                    fontSize: 11.5,
                    fontWeight: 680,
                    background: selectedBuilding.openNow ? "rgb(45 212 191 / 18%)" : "rgb(248 133 141 / 18%)",
                    color: selectedBuilding.openNow ? "#2dd4bf" : "#f8858d",
                    border: `1px solid ${selectedBuilding.openNow ? "#2dd4bf44" : "#f8858d44"}`,
                    whiteSpace: "nowrap",
                  }}
                >
                  {selectedBuilding.openNow ? "Open now" : "Closed now"}
                </span>
              </div>

              <div style={{ display: "grid", gap: 8, padding: 14, borderRadius: 14, background: "rgb(6 11 31 / 65%)", border: "1px solid var(--border-subtle)", fontSize: 13 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, color: "var(--text-primary)" }}>
                  <MapPin size={14} color="#3ab3f8" aria-hidden="true" /> {selectedBuilding.deskLocation}
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8, color: "var(--text-muted)" }}>
                  <Clock size={14} color="#e1b764" aria-hidden="true" /> {selectedBuilding.hoursLabel}
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8, color: "var(--text-muted)" }}>
                  <Phone size={14} color="#2dd4bf" aria-hidden="true" /> {selectedBuilding.phone}
                </div>
                <div style={{ fontSize: 12.5, color: "#bee6fc", marginTop: 2 }}>
                  <Sparkles size={13} style={{ display: "inline", marginRight: 6 }} aria-hidden="true" />
                  {selectedBuilding.pickupNote}
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 135px), 1fr))", gap: 10 }}>
                <div style={{ padding: 12, borderRadius: 12, background: "rgb(248 133 141 / 10%)", border: "1px solid rgb(248 133 141 / 25%)" }}>
                  <div style={{ fontSize: 20, fontWeight: 700, color: "#f8858d" }}>{selectedBuilding.lostCount}</div>
                  <div style={{ fontSize: 12, color: "var(--text-muted)" }}>Lost nearby</div>
                </div>
                <div style={{ padding: 12, borderRadius: 12, background: "rgb(45 212 191 / 10%)", border: "1px solid rgb(45 212 191 / 25%)" }}>
                  <div style={{ fontSize: 20, fontWeight: 700, color: "#2dd4bf" }}>{selectedBuilding.foundCount}</div>
                  <div style={{ fontSize: 12, color: "var(--text-muted)" }}>Found here</div>
                </div>
              </div>

              <div>
                <h3 style={{ margin: "0 0 10px", fontSize: 14, fontWeight: 650, color: "var(--text-primary)" }}>Items at this building</h3>
                {selectedBuilding.items.length ? (
                  <div data-lenis-prevent style={{ display: "grid", gap: 8, maxHeight: 220, overflowY: "auto", paddingRight: 4 }}>
                    {selectedBuilding.items.map((item) => (
                      <Link
                        key={item.id}
                        href={`/items/${item.id}`}
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: 10,
                          padding: "10px 12px",
                          borderRadius: 12,
                          background: "rgb(17 28 64 / 75%)",
                          border: "1px solid var(--border-subtle)",
                          color: "var(--text-primary)",
                          fontSize: 13,
                        }}
                      >
                        <div>
                          <div style={{ fontWeight: 620 }}>{item.title}</div>
                          <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>{item.referenceCode} · {item.category}</div>
                        </div>
                        <StatusChip status={item.kind} />
                      </Link>
                    ))}
                  </div>
                ) : (
                  <p style={{ margin: 0, fontSize: 13, color: "var(--text-muted)" }}>No open reports logged at {selectedBuilding.name} right now.</p>
                )}
              </div>

              <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
                <Link className={styles.button} href={`/report/lost?building=${encodeURIComponent(selectedBuilding.name)}`}>
                  Report lost here <ArrowRight size={14} />
                </Link>
                <Link className={styles.buttonSecondary} href={`/browse?location=${encodeURIComponent(selectedBuilding.name)}`}>
                  Filter board
                </Link>
              </div>
            </div>
          ) : null}
        </SpotlightCard>
      </div>

      <style>{`
        @media (max-width: 960px) {
          .campus-map-grid { grid-template-columns: 1fr !important; }
        }
      `}</style>
    </div>
  );
}
