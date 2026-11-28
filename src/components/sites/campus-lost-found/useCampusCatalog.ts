"use client";

import { useEffect, useState } from "react";
import { parseCatalogResponse } from "@/lib/campus/catalog-response.mjs";

type CampusCatalog = ReturnType<typeof parseCatalogResponse>;

export function useCampusCatalog() {
  const [catalog, setCatalog] = useState<CampusCatalog | null>(null);
  const [catalogError, setCatalogError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/catalogs", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("Campus categories and locations are temporarily unavailable.");
        return parseCatalogResponse(await response.json());
      })
      .then((data) => { if (!controller.signal.aborted) setCatalog(data); })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setCatalogError(error instanceof Error ? error.message : "Could not load campus categories and locations.");
        }
      });
    return () => controller.abort();
  }, [attempt]);

  function retryCatalog() {
    setCatalogError("");
    setAttempt((current) => current + 1);
  }

  return { catalog, catalogError, retryCatalog };
}
