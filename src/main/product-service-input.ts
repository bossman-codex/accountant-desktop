import type { Result } from "../shared/ipc.types";
import {
  PRODUCT_SERVICE_TYPES,
  type ProductServiceCreateInput,
  type ProductServiceImportRow,
  type ProductServiceListQuery,
  type ProductServiceUpdateInput,
} from "../shared/product-service.types";
import { INPUT_INVALID } from "./identity-input";
import { parseId } from "./master-data-input";

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const invalid = <T>(): Result<T> => ({ ok: false, error: INPUT_INVALID });
const PRICE = /^\d{1,16}(?:\.\d{1,4})?$/;

const text = (value: unknown, max: number) =>
  typeof value === "string" &&
  value.trim().length > 0 &&
  value.trim().length <= max
    ? value.trim()
    : null;
const description = (value: unknown): string | null | undefined | false => {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  return typeof value === "string" && value.trim().length <= 2000
    ? value.trim() || null
    : false;
};

export function parseProductServiceList(
  value: unknown,
): Result<ProductServiceListQuery> {
  if (!isObject(value)) return invalid();
  const search =
    value.search === undefined ? undefined : text(value.search, 200);
  const type =
    value.type === undefined
      ? undefined
      : PRODUCT_SERVICE_TYPES.includes(value.type as never)
        ? (value.type as ProductServiceListQuery["type"])
        : null;
  const isActive = value.isActive;
  const limit = value.limit;
  const offset = value.offset;
  if (
    search === null ||
    type === null ||
    (isActive !== undefined && typeof isActive !== "boolean") ||
    (limit !== undefined &&
      (!Number.isInteger(limit) ||
        (limit as number) < 1 ||
        (limit as number) > 200)) ||
    (offset !== undefined &&
      (!Number.isInteger(offset) ||
        (offset as number) < 0 ||
        (offset as number) > 1_000_000))
  )
    return invalid();
  return {
    ok: true,
    data: {
      ...(search ? { search } : {}),
      ...(type ? { type } : {}),
      ...(isActive !== undefined ? { isActive } : {}),
      ...(limit !== undefined ? { limit: limit as number } : {}),
      ...(offset !== undefined ? { offset: offset as number } : {}),
    },
  };
}

export function parseProductServiceCreate(
  value: unknown,
): Result<ProductServiceCreateInput> {
  if (!isObject(value)) return invalid();
  const name = text(value.name, 200);
  const type = PRODUCT_SERVICE_TYPES.includes(value.type as never)
    ? (value.type as ProductServiceCreateInput["type"])
    : null;
  const desc = description(value.description);
  const price =
    typeof value.defaultSellingPrice === "string" &&
    PRICE.test(value.defaultSellingPrice.trim())
      ? value.defaultSellingPrice.trim()
      : null;
  const active = value.isActive;
  if (
    !name ||
    !type ||
    desc === false ||
    !price ||
    (active !== undefined && typeof active !== "boolean")
  )
    return invalid();
  return {
    ok: true,
    data: {
      name,
      type,
      ...(desc !== undefined ? { description: desc } : {}),
      defaultSellingPrice: price,
      ...(active !== undefined ? { isActive: active } : {}),
    },
  };
}

export function parseProductServiceUpdate(
  value: unknown,
): Result<{ id: string; changes: ProductServiceUpdateInput }> {
  if (!isObject(value) || !isObject(value.changes)) return invalid();
  const parsedId = parseId(value.id);
  if (!parsedId.ok) return invalid();
  const raw = value.changes;
  const name = raw.name === undefined ? undefined : text(raw.name, 200);
  const type =
    raw.type === undefined
      ? undefined
      : PRODUCT_SERVICE_TYPES.includes(raw.type as never)
        ? (raw.type as ProductServiceUpdateInput["type"])
        : null;
  const desc = description(raw.description);
  const price =
    raw.defaultSellingPrice === undefined
      ? undefined
      : typeof raw.defaultSellingPrice === "string" &&
          PRICE.test(raw.defaultSellingPrice.trim())
        ? raw.defaultSellingPrice.trim()
        : null;
  const active = raw.isActive;
  if (
    name === null ||
    type === null ||
    desc === false ||
    price === null ||
    (active !== undefined && typeof active !== "boolean")
  )
    return invalid();
  const changes: ProductServiceUpdateInput = {
    ...(name !== undefined ? { name } : {}),
    ...(type !== undefined ? { type } : {}),
    ...(desc !== undefined ? { description: desc } : {}),
    ...(price !== undefined ? { defaultSellingPrice: price } : {}),
    ...(active !== undefined ? { isActive: active } : {}),
  };
  if (!Object.keys(changes).length) return invalid();
  // The version this edit started from; only alongside a real change.
  if (raw.version !== undefined) {
    if (!Number.isInteger(raw.version) || (raw.version as number) < 1)
      return invalid();
    changes.version = raw.version as number;
  }
  return { ok: true, data: { id: parsedId.data, changes } };
}

export function parseProductServiceImport(
  value: unknown,
): Result<ProductServiceImportRow[]> {
  if (!Array.isArray(value) || value.length < 1 || value.length > 500)
    return invalid();
  const rows: ProductServiceImportRow[] = [];
  for (const raw of value) {
    if (!isObject(raw)) return invalid();
    const keys = Object.keys(raw);
    if (
      keys.some(
        (key) =>
          ![
            "name",
            "type",
            "description",
            "defaultSellingPrice",
            "status",
          ].includes(key),
      )
    )
      return invalid();
    if (
      typeof raw.name !== "string" ||
      typeof raw.type !== "string" ||
      typeof raw.defaultSellingPrice !== "string" ||
      (raw.description !== undefined &&
        raw.description !== null &&
        typeof raw.description !== "string") ||
      (raw.status !== undefined && typeof raw.status !== "string")
    )
      return invalid();
    rows.push({
      name: raw.name,
      type: raw.type,
      defaultSellingPrice: raw.defaultSellingPrice,
      ...(raw.description !== undefined
        ? { description: raw.description }
        : {}),
      ...(raw.status !== undefined ? { status: raw.status } : {}),
    });
  }
  return { ok: true, data: rows };
}
