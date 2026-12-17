import {
  isVersionConflict,
  useEditSnapshot,
  VersionConflictNotice,
} from "../master-data/version-conflict";
import { useState } from "react";
import type {
  ApprovalRequest,
  ApprovalRule,
  AuditEvent,
  Branch,
} from "../../shared/control.types";
import { useIdentity } from "../app/identity";
import { useBranches } from "../app/branches";
import { Button } from "../components/Button";
import { EmptyState } from "../components/EmptyState";
import { InlineNotice } from "../components/InlineNotice";
import { StatusBadge } from "../components/StatusBadge";
import { LoadOrError } from "../books/components";
import { useDesktop, useOrgKey, useQuery } from "../books/hooks";
import { DataTable, type DataTableColumn } from "../ui/DataTable";
import { Dialog } from "../ui/Dialog";
import { TextInput } from "../ui/TextInput";
import { SelectInput } from "../ui/SelectInput";
import { DateInput } from "../ui/DateInput";

const message = (error: { message: string }) => error.message;

export function BranchesWorkspace() {
  const desktop = useDesktop(),
    org = useOrgKey(),
    { can } = useIdentity();
  const query = useQuery(
    desktop ? () => desktop.controls.branches.list() : null,
    `${org}:branches`,
  );
  const [editing, setEditing] = useState<Branch | null>(null),
    [adding, setAdding] = useState(false),
    [failure, setFailure] = useState<string | null>(null);
  const rows = query.data?.branches ?? [];
  const columns: DataTableColumn<Branch>[] = [
    {
      key: "name",
      header: "Branch",
      value: (r) => r.name,
      render: (r) => (
        <span className="line-items__stack">
          <strong>{r.name}</strong>
          <span className="line-items__meta">
            {r.isHeadOffice ? "Head office" : "Branch"}
          </span>
        </span>
      ),
    },
    {
      key: "contact",
      header: "Contact",
      value: (r) => r.email ?? r.phone ?? "—",
      render: (r) => <span>{r.email ?? r.phone ?? "—"}</span>,
    },
    {
      key: "status",
      header: "Status",
      value: (r) => (r.isActive ? "Active" : "Inactive"),
      render: (r) => (
        <StatusBadge tone={r.isActive ? "success" : "neutral"}>
          {r.isActive ? "Active" : "Inactive"}
        </StatusBadge>
      ),
    },
  ];
  if (can("branches.manage"))
    columns.push({
      key: "actions",
      header: "",
      align: "right",
      render: (r) => (
        <Button variant="ghost" size="sm" onClick={() => setEditing(r)}>
          Edit
        </Button>
      ),
    });
  return (
    <div className="page">
      <div className="page-header">
        <div className="page-header__titles">
          <h1 className="page-header__title">Branches</h1>
          <p className="page-header__subtitle">
            Locations used to scope daily work and reporting.
          </p>
        </div>
        {can("branches.manage") ? (
          <Button variant="primary" size="sm" onClick={() => setAdding(true)}>
            Add branch
          </Button>
        ) : null}
      </div>
      <div className="page-body settings">
        {failure ? <InlineNotice tone="danger" title={failure} /> : null}
        {query.status === "error" ? (
          <LoadOrError
            status={query.status}
            error={query.error}
            onRetry={query.reload}
            noun="branches"
          />
        ) : (
          <DataTable
            label="Branches"
            columns={columns}
            rows={rows}
            rowKey={(r) => r.id}
            loading={query.status === "loading"}
            emptyState={
              <EmptyState
                title="No branches"
                text="Add the first business location."
                size="compact"
              />
            }
          />
        )}
      </div>
      <BranchDialog
        branch={
          editing
            ? (rows.find((row) => row.id === editing.id) ?? editing)
            : null
        }
        onRefresh={query.refresh}
        open={adding || !!editing}
        onClose={() => {
          setAdding(false);
          setEditing(null);
        }}
        onSaved={() => {
          setAdding(false);
          setEditing(null);
          query.reload();
        }}
        onFailed={setFailure}
      />
    </div>
  );
}

function BranchDialog({
  branch,
  open,
  onClose,
  onSaved,
  onFailed,
  onRefresh,
}: {
  /** The branch as currently shown; the dialog works from a copy taken on opening. */
  branch: Branch | null;
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  onFailed: (v: string) => void;
  onRefresh?: () => void;
}) {
  const desktop = useDesktop();
  const snapshot = useEditSnapshot(open, branch ?? undefined, onRefresh);
  // Until the snapshot of a newly opened branch is taken, use the branch itself.
  const start = !open
    ? undefined
    : snapshot.base?.id === branch?.id
      ? snapshot.base
      : (branch ?? undefined);
  const [key, setKey] = useState<string | null>(null),
    [name, setName] = useState(""),
    [kind, setKind] = useState("branch"),
    [active, setActive] = useState("active"),
    [address, setAddress] = useState(""),
    [phone, setPhone] = useState(""),
    [email, setEmail] = useState(""),
    [busy, setBusy] = useState(false);
  // Refill the form when it opens and when a reload brings a newer version;
  // never because the list behind the dialog refreshed.
  const current = start ? `${start.id}:${start.version ?? ""}` : "new";
  if (!open && key !== null) setKey(null);
  if (open && key !== current) {
    setKey(current);
    setName(start?.name ?? "");
    setKind(start?.isHeadOffice ? "head" : "branch");
    setActive(start?.isActive === false ? "inactive" : "active");
    setAddress(start?.address ?? "");
    setPhone(start?.phone ?? "");
    setEmail(start?.email ?? "");
  }
  const clean = (value: string) => value.trim() || null;
  const save = async () => {
    if (!desktop || !name.trim()) return;
    setBusy(true);
    const input = {
      name: name.trim(),
      isHeadOffice: kind === "head",
      isActive: active === "active",
      address: clean(address),
      phone: clean(phone),
      email: clean(email),
    };
    const result = branch
      ? await desktop.controls.branches.update({
          ...input,
          id: branch.id,
          version: snapshot.version,
        })
      : await desktop.controls.branches.create(input);
    setBusy(false);
    if (!result.ok && branch && isVersionConflict(result.error))
      return snapshot.markConflict();
    if (!result.ok) return onFailed(message(result.error));
    onSaved();
  };
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={branch ? "Edit branch" : "Add branch"}
      dismissible
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            disabled={busy || !name.trim()}
            onClick={() => void save()}
          >
            {busy ? "Saving…" : "Save"}
          </Button>
        </>
      }
    >
      <div className="identity-form">
        {snapshot.conflict ? (
          <VersionConflictNotice
            noun="branch"
            waiting={snapshot.waiting}
            onReload={snapshot.reload}
          />
        ) : null}
        <TextInput label="Name" value={name} onChange={setName} />
        <SelectInput
          label="Type"
          value={kind}
          onChange={(v) => setKind(v ?? "branch")}
          options={[
            { value: "branch", label: "Branch" },
            { value: "head", label: "Head office" },
          ]}
        />
        <TextInput label="Address" value={address} onChange={setAddress} />
        <TextInput label="Phone" value={phone} onChange={setPhone} />
        <TextInput
          label="Email"
          type="email"
          value={email}
          onChange={setEmail}
        />
        <SelectInput
          label="Status"
          value={active}
          onChange={(v) => setActive(v ?? "active")}
          options={[
            { value: "active", label: "Active" },
            { value: "inactive", label: "Inactive" },
          ]}
        />
      </div>
    </Dialog>
  );
}

const values = (value: unknown): Array<[string, string]> =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? Object.entries(value).map(([key, item]) => [
        key.replace(/([A-Z])/g, " $1").replace(/_/g, " "),
        item === null
          ? "—"
          : typeof item === "object"
            ? "Updated"
            : String(item),
      ])
    : [];
export function AuditLogWorkspace() {
  const desktop = useDesktop(),
    org = useOrgKey();
  const { branches } = useBranches();
  const [search, setSearch] = useState(""),
    [fromDate, setFromDate] = useState(""),
    [toDate, setToDate] = useState(""),
    [branchId, setBranchId] = useState(""),
    [entityType, setEntityType] = useState(""),
    [action, setAction] = useState("");
  const query = useQuery(
    desktop
      ? () =>
          desktop.controls.audit.list({
            search: search || undefined,
            fromDate: fromDate || undefined,
            toDate: toDate || undefined,
            branchId: branchId || undefined,
            entityType: entityType || undefined,
            action: action || undefined,
            limit: 100,
            offset: 0,
          })
      : null,
    `${org}:audit:${search}:${fromDate}:${toDate}:${branchId}:${entityType}:${action}`,
  );
  const [selected, setSelected] = useState<AuditEvent | null>(null);
  const rows = query.data?.items ?? [];
  const columns: DataTableColumn<AuditEvent>[] = [
    {
      key: "when",
      header: "When",
      value: (r) => r.createdAt,
      render: (r) => new Date(r.createdAt).toLocaleString(),
    },
    {
      key: "event",
      header: "Event",
      value: (r) => r.summary,
      render: (r) => (
        <span className="line-items__stack">
          <strong>{r.summary}</strong>
          <span className="line-items__meta">{r.entityType}</span>
        </span>
      ),
    },
    {
      key: "actor",
      header: "User",
      value: (r) => r.actorName ?? r.actorEmail ?? "System",
    },
    {
      key: "branch",
      header: "Branch",
      value: (r) => r.branchName ?? "Company-wide",
    },
  ];
  return (
    <div className="page">
      <div className="page-header">
        <div className="page-header__titles">
          <h1 className="page-header__title">Audit log</h1>
          <p className="page-header__subtitle">
            Read-only history of accounting and control changes.
          </p>
        </div>
      </div>
      <div className="page-body settings">
        <div className="filter-bar">
          <TextInput
            label="Search events"
            value={search}
            onChange={setSearch}
          />
          <DateInput label="From" value={fromDate} onChange={setFromDate} />
          <DateInput label="To" value={toDate} onChange={setToDate} />
          <SelectInput
            label="Branch"
            value={branchId}
            onChange={(v) => setBranchId(v ?? "")}
            options={[
              { value: "", label: "All accessible branches" },
              ...branches.map((branch) => ({
                value: branch.id,
                label: branch.name,
              })),
            ]}
          />
          <TextInput
            label="Entity type"
            value={entityType}
            onChange={setEntityType}
          />
          <TextInput label="Action" value={action} onChange={setAction} />
        </div>
        {query.status === "error" ? (
          <LoadOrError
            status={query.status}
            error={query.error}
            onRetry={query.reload}
            noun="audit events"
          />
        ) : (
          <DataTable
            label="Audit history"
            columns={columns}
            rows={rows}
            rowKey={(r) => r.id}
            loading={query.status === "loading"}
            onActivate={(_key, row) => setSelected(row)}
            emptyState={
              <EmptyState
                title="No audit events"
                text="Events appear as work is completed."
                size="compact"
              />
            }
          />
        )}
      </div>
      <Dialog
        open={!!selected}
        onClose={() => setSelected(null)}
        title={selected?.summary ?? "Audit event"}
        description={
          selected ? new Date(selected.createdAt).toLocaleString() : undefined
        }
        dismissible
      >
        {selected ? (
          <div className="audit-detail">
            <p>
              <strong>User:</strong>{" "}
              {selected.actorName ?? selected.actorEmail ?? "System"}
            </p>
            <p>
              <strong>Branch:</strong> {selected.branchName ?? "Company-wide"}
            </p>
            {selected.reason ? (
              <p>
                <strong>Reason:</strong> {selected.reason}
              </p>
            ) : null}
            {values(selected.previousData).length ? (
              <section>
                <h3>Before</h3>
                <dl>
                  {values(selected.previousData).map(([key, value]) => (
                    <div key={key}>
                      <dt>{key}</dt>
                      <dd>{value}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            ) : null}
            {values(selected.afterData).length ? (
              <section>
                <h3>After</h3>
                <dl>
                  {values(selected.afterData).map(([key, value]) => (
                    <div key={key}>
                      <dt>{key}</dt>
                      <dd>{value}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            ) : null}
          </div>
        ) : null}
      </Dialog>
    </div>
  );
}

export function ApprovalsWorkspace() {
  const desktop = useDesktop(),
    org = useOrgKey(),
    { can } = useIdentity();
  const queue = useQuery(
    desktop ? () => desktop.controls.approvals.list() : null,
    `${org}:approvals`,
  );
  const rules = useQuery(
    desktop && can("approvals.manage_rules")
      ? () => desktop.controls.approvalRules.list()
      : null,
    `${org}:approval-rules`,
  );
  const [failure, setFailure] = useState<string | null>(null);
  const decide = async (
    item: ApprovalRequest,
    decision: "approve" | "reject",
  ) => {
    if (!desktop) return;
    const reason =
      decision === "reject"
        ? window.prompt("Reason for rejection")?.trim()
        : undefined;
    if (decision === "reject" && !reason) return;
    const result =
      decision === "approve"
        ? await desktop.controls.approvals.approve(item.id)
        : await desktop.controls.approvals.reject(item.id, reason!);
    if (!result.ok) setFailure(message(result.error));
    else queue.reload();
  };
  const columns: DataTableColumn<ApprovalRequest>[] = [
    { key: "type", header: "Transaction", value: (r) => r.entityType },
    { key: "amount", header: "Amount", align: "right", value: (r) => r.amount },
    { key: "branch", header: "Branch", value: (r) => r.branchName },
    {
      key: "submitted",
      header: "Submitted by",
      value: (r) => r.submittedByName ?? r.submittedByEmail,
    },
  ];
  if (can("approvals.approve"))
    columns.push({
      key: "actions",
      header: "",
      align: "right",
      render: (r) => (
        <span className="button-row">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void decide(r, "reject")}
          >
            Reject
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => void decide(r, "approve")}
          >
            Approve
          </Button>
        </span>
      ),
    });
  return (
    <div className="page">
      <div className="page-header">
        <div className="page-header__titles">
          <h1 className="page-header__title">Approvals</h1>
          <p className="page-header__subtitle">
            Transactions waiting for an independent decision.
          </p>
        </div>
      </div>
      <div className="page-body settings">
        {failure ? <InlineNotice tone="danger" title={failure} /> : null}
        {queue.status === "error" ? (
          <LoadOrError
            status={queue.status}
            error={queue.error}
            onRetry={queue.reload}
            noun="approvals"
          />
        ) : (
          <DataTable
            label="Approval queue"
            columns={columns}
            rows={queue.data?.items ?? []}
            rowKey={(r) => r.id}
            loading={queue.status === "loading"}
            emptyState={
              <EmptyState
                title="Nothing needs approval"
                text="Submitted transactions will appear here."
                size="compact"
              />
            }
          />
        )}{" "}
        {can("approvals.manage_rules") ? (
          <ApprovalRules
            rules={rules.data ?? []}
            reload={rules.reload}
            onFailure={setFailure}
          />
        ) : null}
      </div>
    </div>
  );
}
function ApprovalRules({
  rules,
  reload,
  onFailure,
}: {
  rules: ApprovalRule[];
  reload: () => void;
  onFailure: (v: string) => void;
}) {
  const desktop = useDesktop();
  const { branches, allBranches } = useBranches();
  const [type, setType] = useState<ApprovalRule["transactionType"]>("expense"),
    [threshold, setThreshold] = useState(""),
    [branchId, setBranchId] = useState("");
  const add = async () => {
    if (!desktop) return;
    const result = await desktop.controls.approvalRules.create({
      transactionType: type,
      branchId: branchId || null,
      amountThreshold: threshold || null,
      requiredPermission: "approvals.approve",
      isActive: true,
    });
    if (!result.ok) onFailure(message(result.error));
    else {
      setThreshold("");
      reload();
    }
  };
  return (
    <section className="settings-section">
      <h2>Approval rules</h2>
      <div className="filter-bar">
        <SelectInput
          label="Transaction"
          value={type}
          onChange={(v) =>
            setType((v ?? "expense") as ApprovalRule["transactionType"])
          }
          options={[
            { value: "expense", label: "Expense" },
            { value: "supplier_payment", label: "Supplier payment" },
            { value: "invoice", label: "Invoice" },
            { value: "bill", label: "Bill" },
          ]}
        />
        <SelectInput
          label="Branch scope"
          value={branchId}
          onChange={(v) => setBranchId(v ?? "")}
          options={[
            ...(allBranches ? [{ value: "", label: "All branches" }] : []),
            ...branches.map((branch) => ({
              value: branch.id,
              label: branch.name,
            })),
          ]}
        />
        <TextInput
          label="Minimum amount (optional)"
          value={threshold}
          onChange={setThreshold}
        />
        <Button
          variant="secondary"
          onClick={() => void add()}
          disabled={!allBranches && !branchId}
        >
          Add rule
        </Button>
      </div>
      <ul>
        {rules.map((r) => (
          <li key={r.id}>
            {r.transactionType.replace("_", " ")}{" "}
            {r.amountThreshold ? `from ${r.amountThreshold}` : "— all amounts"}{" "}
            ·{" "}
            {r.branchId
              ? (branches.find((branch) => branch.id === r.branchId)?.name ??
                "Branch")
              : "All branches"}{" "}
            · {r.isActive ? "Active" : "Inactive"}
          </li>
        ))}
      </ul>
    </section>
  );
}
