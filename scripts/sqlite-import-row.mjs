function convertValue(value, json = false) {
  if (value instanceof Date) return json ? value.toISOString() : value;
  if (value && typeof value.toHexString === "function") return value.toHexString();
  if (Array.isArray(value)) return value.map((entry) => convertValue(entry, true));
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, convertValue(child, true)]));
  }
  return value;
}

export function prepareRow(model, row) {
  const fields = model.fields;
  const result = Object.fromEntries(fields.flatMap(({ name, type, isRequired, hasDefaultValue }) => {
    const key = name === "id" ? "_id" : name;
    const value = row[key];
    if (value !== undefined) return [[name, convertValue(value, type === "Json")]];
    if (type === "Json" && isRequired) return [[name, name === "metadata" ? {} : []]];
    if (name === "building" && typeof row.location === "string") return [[name, row.location]];
    if (name === "lastActivityAt" && row.createdAt) return [[name, row.createdAt]];
    if (hasDefaultValue || !isRequired) return [];
    throw new Error(`Legacy collection ${model.dbName} has a document missing required field ${name}.`);
  }));
  return result;
}

