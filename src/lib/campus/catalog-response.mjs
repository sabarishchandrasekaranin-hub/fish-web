/** @param {unknown} value @returns {{ categories: string[], locations: string[] }} */
export function parseCatalogResponse(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Campus filter options returned an invalid response.");
  }
  /** @type {{ categories?: unknown, locations?: unknown, error?: unknown }} */
  const catalog = value;
  if (!Array.isArray(catalog.categories) || !Array.isArray(catalog.locations)) {
    throw new Error(catalog.error || "Campus filter options returned an invalid response.");
  }
  return {
    categories: catalog.categories.filter((entry) => typeof entry === "string"),
    locations: catalog.locations.filter((entry) => typeof entry === "string"),
  };
}
