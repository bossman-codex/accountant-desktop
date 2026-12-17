import type { Result } from "./ipc.types";

export interface Branch {
  id: string;
  name: string;
  branchType: "head_office" | "branch";
  isHeadOffice: boolean;
  address: string | null;
  phone: string | null;
  email: string | null;
  isActive: boolean;
  /** Rises by one on every save. Sent back with an update so a save made from an outdated copy is refused (VERSION_CONFLICT). Absent from APIs without record versions. */
  version?: number;
}
export interface BranchList {
  branches: Branch[];
  multiBranch: boolean;
  allBranches: boolean;
}
export interface BranchInput {
  id?: string;
  name: string;
  isHeadOffice: boolean;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  isActive: boolean;
  /** The version this edit started from; see the record's version. */
  version?: number;
}
export interface AuditEvent {
  id: string;
  entityType: string;
  entityId: string;
  action: string;
  actorName: string | null;
  actorEmail: string | null;
  branchId: string | null;
  branchName: string | null;
  reason: string | null;
  summary: string;
  previousData?: unknown;
  afterData?: unknown;
  createdAt: string;
}
export interface AuditQuery {
  fromDate?: string;
  toDate?: string;
  branchId?: string;
  userId?: string;
  entityId?: string;
  entityType?: string;
  action?: string;
  search?: string;
  limit?: number;
  offset?: number;
}
export interface ApprovalRule {
  id: string;
  transactionType: "expense" | "supplier_payment" | "invoice" | "bill";
  branchId: string | null;
  amountThreshold: string | null;
  requiredPermission: string;
  allowSelfApproval: boolean;
  isActive: boolean;
}
export interface ApprovalRuleInput extends Omit<
  ApprovalRule,
  "id" | "allowSelfApproval"
> {
  id?: string;
}
export interface ApprovalRequest {
  id: string;
  entityType: string;
  entityId: string;
  amount: string;
  status: string;
  branchId: string;
  branchName: string;
  submittedBy: string;
  submittedByName: string | null;
  submittedByEmail: string;
  submittedAt: string;
  decisionReason: string | null;
}
export interface ControlsApi {
  branches: {
    list(): Promise<Result<BranchList>>;
    create(input: BranchInput): Promise<Result<Branch>>;
    update(input: BranchInput & { id: string }): Promise<Result<Branch>>;
  };
  audit: {
    list(
      query: AuditQuery,
    ): Promise<
      Result<{
        items: AuditEvent[];
        hasMore: boolean;
        limit: number;
        offset: number;
      }>
    >;
    get(id: string): Promise<Result<AuditEvent>>;
  };
  approvalRules: {
    list(): Promise<Result<ApprovalRule[]>>;
    create(input: ApprovalRuleInput): Promise<Result<ApprovalRule>>;
    update(
      input: ApprovalRuleInput & { id: string },
    ): Promise<Result<ApprovalRule>>;
  };
  approvals: {
    list(): Promise<
      Result<{
        items: ApprovalRequest[];
        hasMore: boolean;
        limit: number;
        offset: number;
      }>
    >;
    submit(
      kind: "invoice" | "bill",
      id: string,
    ): Promise<Result<{ id: string; status: string }>>;
    approve(
      id: string,
      reason?: string,
    ): Promise<
      Result<{ id: string; status: string; journalId: string | null }>
    >;
    reject(
      id: string,
      reason: string,
    ): Promise<
      Result<{ id: string; status: string; journalId: string | null }>
    >;
  };
}
