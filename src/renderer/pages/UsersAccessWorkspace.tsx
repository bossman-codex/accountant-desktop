import { useMemo, useState } from "react";
import type {
  Invitation,
  OrganizationMember,
} from "../../shared/master-data.types";
import type { Branch } from "../../shared/control.types";
import { useIdentity } from "../app/identity";
import { Button } from "../components/Button";
import { EmptyState } from "../components/EmptyState";
import { InlineNotice } from "../components/InlineNotice";
import { StatusBadge } from "../components/StatusBadge";
import { DataTable, type DataTableColumn } from "../ui/DataTable";
import { Dialog } from "../ui/Dialog";
import { SelectInput } from "../ui/SelectInput";
import { TextInput } from "../ui/TextInput";
import { useToasts } from "../ui/Toasts";
import { LoadOrError } from "../books/components";
import { useDesktop, useOrgKey, useQuery } from "../books/hooks";
import { describeMasterDataError } from "../master-data/errors";

/**
 * Business-readable role names. The API's vocabulary is an implementation
 * detail; nobody should have to read `finance_manager` to understand access.
 */
const ROLE_LABEL: Record<string, string> = {
  owner: "Owner",
  admin: "Administrator",
  accountant: "Accountant",
  bookkeeper: "Bookkeeper",
  finance_manager: "Finance manager",
  auditor: "Auditor (read only)",
};

/** What each role is for, in one line, so a choice is informed. */
const ROLE_SUMMARY: Record<string, string> = {
  owner: "Full authority over the company, including who has access.",
  admin: "Runs day-to-day operations. Cannot change who has access.",
  accountant:
    "Keeps the books: invoices, bills, payments, accounts and reports.",
  bookkeeper: "Records work for someone else to post.",
  finance_manager: "Accounting, plus payroll and period close.",
  auditor: "Can read the books but change nothing.",
};

const roleLabel = (role: string) => ROLE_LABEL[role] ?? role;

const displayName = (member: OrganizationMember) => {
  const name = [member.firstName, member.lastName]
    .filter(Boolean)
    .join(" ")
    .trim();
  return name || member.email;
};

/**
 * Settings → Users & Access: who can work in this company, and with what
 * authority.
 *
 * The owner holds ultimate authority. This screen only offers what the current
 * user is actually allowed to do — but the service refuses regardless, so a
 * hidden control is a courtesy, never the control itself.
 */
export function UsersAccessWorkspace() {
  const desktop = useDesktop();
  const orgKey = useOrgKey();
  const { can, snapshot } = useIdentity();
  const toasts = useToasts();
  const mayManage = can("organization.manage_members") && !!desktop;

  const members = useQuery(
    desktop ? () => desktop.access.members() : null,
    `${orgKey}:members`,
  );
  const invitations = useQuery(
    desktop && mayManage ? () => desktop.access.invitations() : null,
    `${orgKey}:invitations`,
  );
  const branches = useQuery(
    desktop && can("branches.assign")
      ? () => desktop.controls.branches.list()
      : null,
    `${orgKey}:member-branches`,
  );
  const [failure, setFailure] = useState<string | null>(null);
  const [inviting, setInviting] = useState(false);
  const [editing, setEditing] = useState<OrganizationMember | null>(null);

  const rows = useMemo(() => members.data ?? [], [members.data]);
  const activeOwners = rows.filter(
    (m) => m.role === "owner" && m.status === "active",
  ).length;

  const columns: DataTableColumn<OrganizationMember>[] = [
    {
      key: "name",
      header: "Name",
      value: (m) => displayName(m),
      sortable: true,
      render: (m) => (
        <span className="line-items__stack">
          <span className="line-items__strong">{displayName(m)}</span>
          <span className="line-items__meta">{m.email}</span>
        </span>
      ),
    },
    {
      key: "role",
      header: "Access",
      width: "14rem",
      value: (m) => roleLabel(m.role),
      sortable: true,
      render: (m) => (
        <StatusBadge tone={m.role === "owner" ? "success" : "neutral"}>
          {roleLabel(m.role)}
        </StatusBadge>
      ),
    },
    {
      key: "status",
      header: "Status",
      width: "8rem",
      value: (m) => m.status,
      render: (m) => (
        <StatusBadge tone={m.status === "active" ? "success" : "neutral"}>
          {m.status === "active" ? "Active" : "No access"}
        </StatusBadge>
      ),
    },
  ];

  if (mayManage)
    columns.push({
      key: "actions",
      header: "",
      width: "8rem",
      align: "right",
      render: (m) => (
        <Button variant="ghost" size="sm" onClick={() => setEditing(m)}>
          Change access
        </Button>
      ),
    });

  return (
    <div className="page">
      <div className="page-header">
        <div className="page-header__titles">
          <h1 className="page-header__title">Users &amp; access</h1>
          <p className="page-header__subtitle">
            Who can work in this company, and with what authority.
          </p>
        </div>
        {mayManage ? (
          <div className="page-header__actions">
            <Button
              variant="primary"
              size="sm"
              onClick={() => setInviting(true)}
            >
              Invite user
            </Button>
          </div>
        ) : null}
      </div>

      <div className="page-body settings">
        {!mayManage ? (
          <InlineNotice
            tone="info"
            title="You can see who has access but not change it"
          >
            Only an owner can invite people or change what someone may do.
          </InlineNotice>
        ) : null}
        {failure ? <InlineNotice tone="danger" title={failure} /> : null}

        {members.status === "error" ? (
          <LoadOrError
            status={members.status}
            error={members.error}
            onRetry={members.reload}
            noun="members"
          />
        ) : (
          <DataTable
            label="People with access"
            columns={columns}
            rows={rows}
            rowKey={(m) => m.id}
            loading={members.status === "loading"}
            emptyState={
              <EmptyState
                title="No one else has access yet"
                text="Invite the people who work on this company's books."
                size="compact"
                {...(mayManage
                  ? {
                      action: (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => setInviting(true)}
                        >
                          Invite user
                        </Button>
                      ),
                    }
                  : {})}
              />
            }
          />
        )}
        {mayManage ? (
          <section className="settings-section">
            <h2>Pending invitations</h2>
            <InvitationList
              invitations={(invitations.data ?? []).filter(
                (item) => !item.acceptedAt && !item.revokedAt,
              )}
              onRevoke={async (invitation) => {
                if (!desktop) return;
                const result = await desktop.access.revokeInvitation(
                  invitation.id,
                );
                if (!result.ok)
                  setFailure(describeMasterDataError(result.error));
                else invitations.reload();
              }}
            />
          </section>
        ) : null}
      </div>

      <InviteDialog
        open={inviting}
        onClose={() => setInviting(false)}
        onInvited={(email) => {
          toasts.confirm(
            "Invitation created",
            `${email} can now accept it and join.`,
          );
          members.reload();
          invitations.reload();
        }}
        onFailed={setFailure}
      />
      <AccessDialog
        member={editing}
        isLastActiveOwner={
          !!editing && editing.role === "owner" && activeOwners <= 1
        }
        isSelf={editing?.userId === snapshot?.user?.id}
        onClose={() => setEditing(null)}
        onSaved={(member) => {
          setEditing(null);
          toasts.confirm(
            "Access updated",
            `${displayName(member)} is now ${roleLabel(member.role).toLowerCase()}.`,
          );
          members.reload();
        }}
        onFailed={setFailure}
        branches={branches.data?.branches ?? []}
        mayAssignBranches={can("branches.assign")}
      />
    </div>
  );
}

function InvitationList({
  invitations,
  onRevoke,
}: {
  invitations: Invitation[];
  onRevoke: (item: Invitation) => void;
}) {
  if (!invitations.length)
    return (
      <EmptyState
        title="No pending invitations"
        text="New invitations appear here until accepted or revoked."
        size="compact"
      />
    );
  return (
    <ul className="settings-list">
      {invitations.map((item) => (
        <li key={item.id}>
          <span>
            <strong>{item.email}</strong> · {roleLabel(item.role)} · expires{" "}
            {new Date(item.expiresAt).toLocaleString()}
          </span>
          <Button variant="ghost" size="sm" onClick={() => onRevoke(item)}>
            Revoke
          </Button>
        </li>
      ))}
    </ul>
  );
}

const ROLE_OPTIONS = Object.keys(ROLE_LABEL).map((role) => ({
  value: role,
  label: roleLabel(role),
}));

function InviteDialog({
  open,
  onClose,
  onInvited,
  onFailed,
}: {
  open: boolean;
  onClose: () => void;
  onInvited: (email: string) => void;
  onFailed: (message: string) => void;
}) {
  const desktop = useDesktop();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("accountant");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [token, setToken] = useState<string | null>(null);

  const submit = async () => {
    if (!desktop || busy) return;
    setBusy(true);
    setError(null);
    const result = await desktop.access.invite({ email: email.trim(), role });
    setBusy(false);
    if (!result.ok) {
      const message = describeMasterDataError(result.error);
      setError(message);
      return onFailed(message);
    }
    setToken(result.data.token ?? null);
    onInvited(result.data.email);
  };

  return (
    <Dialog
      open={open}
      onClose={busy ? () => undefined : onClose}
      title="Invite user"
      description="Share the one-time code with the invited person. It is shown only here."
      dismissible
      footer={
        <>
          <Button
            variant="secondary"
            onClick={() => {
              setToken(null);
              setEmail("");
              onClose();
            }}
            disabled={busy}
          >
            {token ? "Done" : "Cancel"}
          </Button>
          {!token ? (
            <Button
              variant="primary"
              onClick={() => void submit()}
              disabled={busy || email.trim() === ""}
            >
              {busy ? "Inviting…" : "Send invitation"}
            </Button>
          ) : null}
        </>
      }
    >
      <div className="identity-form">
        {error ? <InlineNotice tone="danger" title={error} /> : null}
        {token ? (
          <InlineNotice tone="info" title="Invitation created">
            <div className="line-items__stack">
              <code>{token}</code>
              <Button
                variant="secondary"
                size="sm"
                onClick={async () => {
                  if (!desktop) return;
                  const result =
                    await desktop.access.copyInvitationToken(token);
                  if (!result.ok)
                    setError(describeMasterDataError(result.error));
                }}
              >
                Copy code
              </Button>
            </div>
          </InlineNotice>
        ) : (
          <>
            <TextInput
              label="Email"
              value={email}
              onChange={setEmail}
              type="email"
              inputMode="email"
              required
              disabled={busy}
              maxLength={254}
            />
            <SelectInput
              label="Access"
              value={role}
              onChange={(v) => setRole(v ?? "accountant")}
              options={ROLE_OPTIONS}
            />
            <p className="field__help">{ROLE_SUMMARY[role]}</p>
          </>
        )}
      </div>
    </Dialog>
  );
}

function AccessDialog({
  member,
  isLastActiveOwner,
  isSelf,
  onClose,
  onSaved,
  onFailed,
  branches,
  mayAssignBranches,
}: {
  member: OrganizationMember | null;
  isLastActiveOwner: boolean;
  isSelf: boolean;
  onClose: () => void;
  onSaved: (member: OrganizationMember) => void;
  onFailed: (message: string) => void;
  branches: Branch[];
  mayAssignBranches: boolean;
}) {
  const desktop = useDesktop();
  const [role, setRole] = useState<string>("accountant");
  const [status, setStatus] = useState<"active" | "inactive">("active");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [branchAccessMode, setBranchAccessMode] = useState<"all" | "specific">(
    "all",
  );
  const [branchIds, setBranchIds] = useState<string[]>([]);
  const [openedFor, setOpenedFor] = useState<string | null>(null);

  if (member && openedFor !== member.id) {
    setOpenedFor(member.id);
    setRole(member.role);
    setStatus(member.status);
    setError(null);
    setBranchAccessMode(member.branchAccessMode ?? "all");
    setBranchIds(member.branchIds ?? []);
  }

  const submit = async () => {
    if (!desktop || !member || busy) return;
    setBusy(true);
    setError(null);
    const result = await desktop.access.updateMember({
      id: member.id,
      role,
      status,
      ...(mayAssignBranches
        ? {
            branchAccessMode,
            branchIds: branchAccessMode === "specific" ? branchIds : [],
          }
        : {}),
    });
    setBusy(false);
    if (!result.ok) {
      const message = describeMasterDataError(result.error);
      setError(message);
      return onFailed(message);
    }
    onSaved(result.data);
  };

  const changed =
    !!member &&
    (role !== member.role ||
      status !== member.status ||
      (mayAssignBranches &&
        (branchAccessMode !== (member.branchAccessMode ?? "all") ||
          branchIds.join() !== (member.branchIds ?? []).join())));

  return (
    <Dialog
      open={member !== null}
      onClose={busy ? () => undefined : onClose}
      title={member ? `Access for ${displayName(member)}` : "Access"}
      description={member?.email}
      dismissible
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="primary"
            onClick={() => void submit()}
            disabled={busy || !changed}
          >
            {busy ? "Saving…" : "Save access"}
          </Button>
        </>
      }
    >
      <div className="identity-form">
        {error ? <InlineNotice tone="danger" title={error} /> : null}
        {isLastActiveOwner ? (
          <InlineNotice tone="warning" title="This is the company's only owner">
            A company must always keep one active owner. Make someone else an
            owner first.
          </InlineNotice>
        ) : null}
        {isSelf && !isLastActiveOwner ? (
          <InlineNotice tone="warning" title="This is your own access">
            Reducing it may remove your ability to manage this company.
          </InlineNotice>
        ) : null}
        <SelectInput
          label="Access"
          value={role}
          onChange={(v) => setRole(v ?? role)}
          options={ROLE_OPTIONS}
        />
        <p className="field__help">{ROLE_SUMMARY[role]}</p>
        <SelectInput
          label="Status"
          value={status}
          onChange={(v) => setStatus(v === "inactive" ? "inactive" : "active")}
          options={[
            { value: "active", label: "Active" },
            { value: "inactive", label: "No access" },
          ]}
          help="Removing access keeps the person's history in the books."
        />
        {mayAssignBranches ? (
          <>
            <SelectInput
              label="Branch access"
              value={branchAccessMode}
              onChange={(v) =>
                setBranchAccessMode(v === "specific" ? "specific" : "all")
              }
              options={[
                { value: "all", label: "All branches" },
                { value: "specific", label: "Specific branches" },
              ]}
            />
            {branchAccessMode === "specific" ? (
              <div className="identity-form">
                {branches
                  .filter((b) => b.isActive)
                  .map((branch) => (
                    <label key={branch.id} className="checkbox-row">
                      <input
                        type="checkbox"
                        checked={branchIds.includes(branch.id)}
                        onChange={(e) =>
                          setBranchIds(
                            e.target.checked
                              ? [...branchIds, branch.id]
                              : branchIds.filter((id) => id !== branch.id),
                          )
                        }
                      />
                      <span>{branch.name}</span>
                    </label>
                  ))}
              </div>
            ) : null}
          </>
        ) : null}
      </div>
    </Dialog>
  );
}
