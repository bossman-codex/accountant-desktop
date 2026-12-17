import type { ApiClient } from "./client";
import { clientError } from "./errors";
import type {
  ApprovalRequest,
  ApprovalRule,
  ApprovalRuleInput,
  AuditEvent,
  AuditQuery,
  Branch,
  BranchInput,
} from "../shared/control.types";

type Scope = () => string | null;
const object = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null;
const string = (v: unknown): v is string => typeof v === "string";
const nullableString = (v: unknown): v is string | null =>
  v === null || string(v);
const bool = (v: unknown): v is boolean => typeof v === "boolean";
function envelope(v: unknown): unknown {
  if (!object(v) || !("data" in v)) throw new Error("Missing data envelope");
  return v.data;
}
function branch(v: unknown): Branch {
  if (
    !object(v) ||
    !string(v.id) ||
    !string(v.name) ||
    !string(v.branchType) ||
    !bool(v.isHeadOffice) ||
    !bool(v.isActive)
  )
    throw new Error("Invalid branch");
  return {
    id: v.id,
    name: v.name,
    branchType: v.branchType === "head_office" ? "head_office" : "branch",
    isHeadOffice: v.isHeadOffice,
    address: nullableString(v.address) ? v.address : null,
    phone: nullableString(v.phone) ? v.phone : null,
    email: nullableString(v.email) ? v.email : null,
    isActive: v.isActive,
    ...(Number.isInteger(v.version) && (v.version as number) > 0
      ? { version: v.version as number }
      : {}),
  };
}
function audit(v: unknown): AuditEvent {
  if (
    !object(v) ||
    !string(v.id) ||
    !string(v.entityType) ||
    !string(v.entityId) ||
    !string(v.action) ||
    !string(v.createdAt)
  )
    throw new Error("Invalid audit event");
  return {
    id: v.id,
    entityType: v.entityType,
    entityId: v.entityId,
    action: v.action,
    actorName: nullableString(v.actorName) ? v.actorName : null,
    actorEmail: nullableString(v.actorEmail) ? v.actorEmail : null,
    branchId: nullableString(v.branchId) ? v.branchId : null,
    branchName: nullableString(v.branchName) ? v.branchName : null,
    reason: nullableString(v.reason) ? v.reason : null,
    summary: string(v.summary) ? v.summary : v.action,
    previousData: v.previousData,
    afterData: v.afterData,
    createdAt: v.createdAt,
  };
}
function rule(v: unknown): ApprovalRule {
  if (
    !object(v) ||
    !string(v.id) ||
    !string(v.transactionType) ||
    !string(v.requiredPermission) ||
    !bool(v.isActive)
  )
    throw new Error("Invalid approval rule");
  return {
    id: v.id,
    transactionType: v.transactionType as ApprovalRule["transactionType"],
    branchId: nullableString(v.branchId) ? v.branchId : null,
    amountThreshold: nullableString(v.amountThreshold)
      ? v.amountThreshold
      : null,
    requiredPermission: v.requiredPermission,
    allowSelfApproval: v.allowSelfApproval === true,
    isActive: v.isActive,
  };
}
function approval(v: unknown): ApprovalRequest {
  if (
    !object(v) ||
    !string(v.id) ||
    !string(v.entityType) ||
    !string(v.entityId) ||
    !string(v.amount) ||
    !string(v.status) ||
    !string(v.branchId) ||
    !string(v.branchName) ||
    !string(v.submittedBy) ||
    !string(v.submittedByEmail) ||
    !string(v.submittedAt)
  )
    throw new Error("Invalid approval");
  return {
    id: v.id,
    entityType: v.entityType,
    entityId: v.entityId,
    amount: v.amount,
    status: v.status,
    branchId: v.branchId,
    branchName: v.branchName,
    submittedBy: v.submittedBy,
    submittedByName: nullableString(v.submittedByName)
      ? v.submittedByName
      : null,
    submittedByEmail: v.submittedByEmail,
    submittedAt: v.submittedAt,
    decisionReason: nullableString(v.decisionReason) ? v.decisionReason : null,
  };
}

export function controlsApi(client: ApiClient, scope: Scope) {
  const org = () => {
    const value = scope();
    if (!value)
      throw clientError(
        "ORGANIZATION_REQUIRED",
        "Choose a company to continue.",
        "validation",
      );
    return value;
  };
  const body = (values: Record<string, unknown>) => ({
    organizationId: org(),
    ...values,
  });
  const query = (values: Record<string, unknown> = {}) =>
    Object.fromEntries(
      Object.entries({ organizationId: org(), ...values })
        .filter(([, v]) => v !== undefined)
        .map(([k, v]) => [k, String(v)]),
    );
  return {
    branches: {
      list: () =>
        client.request(
          "/branches",
          (v) => {
            const d = envelope(v);
            if (
              !object(d) ||
              !Array.isArray(d.branches) ||
              !bool(d.multiBranch) ||
              !bool(d.allBranches)
            )
              throw new Error("Invalid branches");
            return {
              branches: d.branches.map(branch),
              multiBranch: d.multiBranch,
              allBranches: d.allBranches,
            };
          },
          { query: query() },
        ),
      create: (i: BranchInput) =>
        client.request("/branches", (v) => branch(envelope(v)), {
          method: "POST",
          body: body({ ...i }),
        }),
      update: ({ id, ...i }: BranchInput & { id: string }) =>
        client.request(`/branches/${id}`, (v) => branch(envelope(v)), {
          method: "PATCH",
          body: body(i),
        }),
    },
    audit: {
      list: (q: AuditQuery) =>
        client.request(
          "/audit-events",
          (v) => {
            const d = envelope(v);
            if (!object(d) || !Array.isArray(d.items))
              throw new Error("Invalid audit list");
            return {
              items: d.items.map(audit),
              hasMore: d.hasMore === true,
              limit: Number(d.limit),
              offset: Number(d.offset),
            };
          },
          { query: query({ ...q }) },
        ),
      get: (id: string) =>
        client.request(`/audit-events/${id}`, (v) => audit(envelope(v)), {
          query: query(),
        }),
    },
    approvalRules: {
      list: () =>
        client.request(
          "/approval-rules",
          (v) => {
            const d = envelope(v);
            if (!Array.isArray(d)) throw new Error("Invalid rules");
            return d.map(rule);
          },
          { query: query() },
        ),
      create: (i: ApprovalRuleInput) =>
        client.request("/approval-rules", (v) => rule(envelope(v)), {
          method: "POST",
          body: body({ ...i }),
        }),
      update: ({ id, ...i }: ApprovalRuleInput & { id: string }) =>
        client.request(`/approval-rules/${id}`, (v) => rule(envelope(v)), {
          method: "PATCH",
          body: body(i),
        }),
    },
    approvals: {
      list: () =>
        client.request(
          "/approvals",
          (v) => {
            const d = envelope(v);
            if (!object(d) || !Array.isArray(d.items))
              throw new Error("Invalid approvals");
            return {
              items: d.items.map(approval),
              hasMore: d.hasMore === true,
              limit: Number(d.limit),
              offset: Number(d.offset),
            };
          },
          { query: query() },
        ),
      submit: (kind: "invoice" | "bill", id: string) =>
        client.request(
          `/${kind}s/${id}/submit-approval`,
          (v) => envelope(v) as { id: string; status: string },
          { method: "POST", body: body({}) },
        ),
      approve: (id: string, reason?: string) =>
        client.request(
          `/approvals/${id}/approve`,
          (v) =>
            envelope(v) as {
              id: string;
              status: string;
              journalId: string | null;
            },
          { method: "POST", body: body({ reason }) },
        ),
      reject: (id: string, reason: string) =>
        client.request(
          `/approvals/${id}/reject`,
          (v) =>
            envelope(v) as {
              id: string;
              status: string;
              journalId: string | null;
            },
          { method: "POST", body: body({ reason }) },
        ),
    },
  };
}
