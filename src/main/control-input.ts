import type { Result } from "../shared/ipc.types";
import type {
  ApprovalRuleInput,
  AuditQuery,
  BranchInput,
} from "../shared/control.types";
import { INPUT_INVALID } from "./identity-input";

const object = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null;
const uuid = (v: unknown): v is string =>
  typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(v);
const optional = (v: unknown, max: number) =>
  v === undefined || v === null || (typeof v === "string" && v.length <= max);
export function parseBranchInput(value: unknown): Result<BranchInput> {
  if (
    !object(value) ||
    typeof value.name !== "string" ||
    !value.name.trim() ||
    value.name.length > 200 ||
    typeof value.isHeadOffice !== "boolean" ||
    typeof value.isActive !== "boolean" ||
    !optional(value.address, 2000) ||
    !optional(value.phone, 50) ||
    !optional(value.email, 254)
  )
    return { ok: false, error: INPUT_INVALID };
  return {
    ok: true,
    data: {
      name: value.name.trim(),
      isHeadOffice: value.isHeadOffice,
      isActive: value.isActive,
      address: value.address as string | null | undefined,
      phone: value.phone as string | null | undefined,
      email: value.email as string | null | undefined,
    },
  };
}
export function parseBranchUpdate(
  value: unknown,
): Result<BranchInput & { id: string }> {
  if (
    !object(value) ||
    !uuid(value.id) ||
    !(
      value.version === undefined ||
      (Number.isInteger(value.version) && (value.version as number) > 0)
    )
  )
    return { ok: false, error: INPUT_INVALID };
  const parsed = parseBranchInput(value);
  return parsed.ok
    ? {
        ok: true,
        data: {
          ...parsed.data,
          id: value.id,
          ...(value.version !== undefined
            ? { version: value.version as number }
            : {}),
        },
      }
    : parsed;
}
export function parseAuditQuery(value: unknown): Result<AuditQuery> {
  if (!object(value)) return { ok: false, error: INPUT_INVALID };
  for (const key of [
    "fromDate",
    "toDate",
    "branchId",
    "userId",
    "entityId",
    "entityType",
    "action",
    "search",
  ] as const)
    if (value[key] !== undefined && typeof value[key] !== "string")
      return { ok: false, error: INPUT_INVALID };
  return { ok: true, data: value as AuditQuery };
}
export function parseApprovalRule(value: unknown): Result<ApprovalRuleInput> {
  if (
    !object(value) ||
    !["expense", "supplier_payment", "invoice", "bill"].includes(
      String(value.transactionType),
    ) ||
    !(
      value.branchId === null ||
      value.branchId === undefined ||
      uuid(value.branchId)
    ) ||
    !(
      value.amountThreshold === null ||
      value.amountThreshold === undefined ||
      typeof value.amountThreshold === "string"
    ) ||
    typeof value.requiredPermission !== "string" ||
    typeof value.isActive !== "boolean"
  )
    return { ok: false, error: INPUT_INVALID };
  return { ok: true, data: value as unknown as ApprovalRuleInput };
}
export function parseApprovalRuleUpdate(
  value: unknown,
): Result<ApprovalRuleInput & { id: string }> {
  if (!object(value) || !uuid(value.id))
    return { ok: false, error: INPUT_INVALID };
  const parsed = parseApprovalRule(value);
  return parsed.ok
    ? { ok: true, data: { ...parsed.data, id: value.id } }
    : parsed;
}
export function parseDecision(
  value: unknown,
): Result<{ id: string; reason?: string }> {
  if (
    !object(value) ||
    !uuid(value.id) ||
    !(
      value.reason === undefined ||
      (typeof value.reason === "string" && value.reason.length <= 2000)
    )
  )
    return { ok: false, error: INPUT_INVALID };
  return {
    ok: true,
    data: { id: value.id, reason: value.reason as string | undefined },
  };
}
export function parseApprovalSubmit(
  value: unknown,
): Result<{ kind: "invoice" | "bill"; id: string }> {
  if (
    !object(value) ||
    !uuid(value.id) ||
    (value.kind !== "invoice" && value.kind !== "bill")
  )
    return { ok: false, error: INPUT_INVALID };
  return { ok: true, data: { kind: value.kind, id: value.id } };
}
