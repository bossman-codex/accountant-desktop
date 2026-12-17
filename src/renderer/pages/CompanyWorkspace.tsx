import {
  isVersionConflict,
  VersionConflictNotice,
} from "../master-data/version-conflict";
import { useEffect, useRef, useState } from "react";
import type { Company } from "../../shared/master-data.types";
import { useIdentity } from "../app/identity";
import { Button } from "../components/Button";
import { InlineNotice } from "../components/InlineNotice";
import { TextArea } from "../ui/TextArea";
import { TextInput } from "../ui/TextInput";
import { SelectInput } from "../ui/SelectInput";
import { FormRow, FormSection } from "../ui/form/FormLayout";
import { useToasts } from "../ui/Toasts";
import { LoadOrError } from "../books/components";
import { useDesktop, useOrgKey, useQuery } from "../books/hooks";
import { describeMasterDataError } from "../master-data/errors";

interface Draft {
  name: string;
  legalName: string;
  registrationNumber: string;
  taxIdentificationNumber: string;
  email: string;
  phone: string;
  address: string;
  invoiceBranchDisplay: Company["invoiceBranchDisplay"];
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const toDraft = (company: Company): Draft => ({
  name: company.name,
  legalName: company.legalName ?? "",
  registrationNumber: company.registrationNumber ?? "",
  taxIdentificationNumber: company.taxIdentificationNumber ?? "",
  email: company.email ?? "",
  phone: company.phone ?? "",
  address: company.address ?? "",
  invoiceBranchDisplay: company.invoiceBranchDisplay,
});

/**
 * Settings → Company: who this company is, as its customers see it.
 *
 * Presentation and identity only. Nothing here is a precondition for posting:
 * a company with no address keeps invoicing exactly as before. The company's
 * name lives on the organization record and is edited here rather than being
 * duplicated into a second field.
 */
export function CompanyWorkspace() {
  const desktop = useDesktop();
  const orgKey = useOrgKey();
  const { can } = useIdentity();
  const toasts = useToasts();
  const mayEdit = can("organization.manage_profile") && !!desktop;

  const query = useQuery(
    desktop ? () => desktop.company.get() : null,
    `${orgKey}:company`,
  );
  const [draft, setDraft] = useState<Draft | null>(null);
  const [errors, setErrors] = useState<Partial<Record<keyof Draft, string>>>(
    {},
  );
  const [failure, setFailure] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // The saved record the draft started from; its version goes with the save.
  const [base, setBase] = useState<Company | null>(null);
  // Someone else saved since `base` while there were unsaved edits here.
  const [changedElsewhere, setChangedElsewhere] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const latest = useRef({ draft, base, waiting });
  latest.current = { draft, base, waiting };

  const adopt = (company: Company) => {
    setBase(company);
    setDraft(toDraft(company));
    setChangedElsewhere(false);
    setWaiting(false);
  };

  // The form follows the saved record (including other people's saves, which
  // arrive as live updates) until the user starts editing it. With unsaved
  // edits, a newer saved version is announced instead of overwriting them.
  useEffect(() => {
    const company = query.data;
    if (!company) return;
    const { draft, base, waiting } = latest.current;
    const clean =
      !base ||
      !draft ||
      JSON.stringify(toDraft(base)) === JSON.stringify(draft);
    const newer = !!base && company.version !== base.version;
    if (clean || (waiting && newer)) adopt(company);
    else if (newer) setChangedElsewhere(true);
  }, [query.data]);

  const reload = () => {
    if (query.data && query.data.version !== base?.version) adopt(query.data);
    else {
      setWaiting(true);
      query.refresh();
    }
  };

  if (query.status !== "ready" || !draft)
    return (
      <div className="page">
        <div className="page-body">
          <LoadOrError
            status={query.status}
            error={query.error}
            onRetry={query.reload}
            noun="company"
          />
        </div>
      </div>
    );

  const set = (key: keyof Draft) => (value: string) => {
    setDraft((current) => (current ? { ...current, [key]: value } : current));
    setErrors((current) => ({ ...current, [key]: undefined }));
    setFailure(null);
  };

  const dirty = base
    ? JSON.stringify(toDraft(base)) !== JSON.stringify(draft)
    : false;

  const save = async () => {
    if (!desktop || saving) return;
    const next: Partial<Record<keyof Draft, string>> = {};
    if (draft.name.trim() === "") next.name = "Enter the company name.";
    if (draft.email.trim() !== "" && !EMAIL.test(draft.email.trim()))
      next.email = "Enter a valid email address, or leave it empty.";
    setErrors(next);
    if (Object.keys(next).length) return;

    setSaving(true);
    setFailure(null);
    // Empty means "no value", which the service stores as null rather than "".
    const value = (text: string) => (text.trim() === "" ? null : text.trim());
    const result = await desktop.company.save({
      name: draft.name.trim(),
      legalName: value(draft.legalName),
      registrationNumber: value(draft.registrationNumber),
      taxIdentificationNumber: value(draft.taxIdentificationNumber),
      email: value(draft.email),
      phone: value(draft.phone),
      address: value(draft.address),
      invoiceBranchDisplay: draft.invoiceBranchDisplay,
      version: base?.version,
    });
    setSaving(false);
    if (!result.ok && isVersionConflict(result.error)) {
      setChangedElsewhere(true);
      query.refresh();
      return;
    }
    if (!result.ok) return setFailure(describeMasterDataError(result.error));
    adopt(result.data);
    toasts.confirm(
      "Company details saved",
      "They appear on documents your customers receive.",
    );
    query.reload();
  };

  return (
    <div className="page">
      <div className="page-header">
        <div className="page-header__titles">
          <h1 className="page-header__title">Company</h1>
          <p className="page-header__subtitle">
            How this company identifies itself on invoices and receipts its
            customers receive.
          </p>
        </div>
        {mayEdit ? (
          <div className="page-header__actions">
            <Button
              variant="primary"
              size="sm"
              onClick={() => void save()}
              disabled={saving || !dirty}
            >
              {saving ? "Saving…" : "Save changes"}
            </Button>
          </div>
        ) : null}
      </div>

      <div className="page-body settings">
        {!mayEdit ? (
          <InlineNotice
            tone="info"
            title="You can see these details but not change them"
          >
            Ask an owner or administrator to update the company's details.
          </InlineNotice>
        ) : null}
        {changedElsewhere ? (
          <VersionConflictNotice
            noun="company's details"
            waiting={waiting}
            onReload={reload}
          />
        ) : null}
        {failure ? <InlineNotice tone="danger" title={failure} /> : null}

        <FormSection title="Company details">
          <FormRow columns={2}>
            <TextInput
              label="Company name"
              value={draft.name}
              onChange={set("name")}
              required
              disabled={!mayEdit || saving}
              maxLength={200}
              error={errors.name ?? null}
              help="Shown at the top of every customer document."
            />
            <TextInput
              label="Legal name"
              value={draft.legalName}
              onChange={set("legalName")}
              disabled={!mayEdit || saving}
              maxLength={200}
              placeholder="If different from the company name"
            />
          </FormRow>
          <FormRow columns={2}>
            <TextInput
              label="Registration number"
              value={draft.registrationNumber}
              onChange={set("registrationNumber")}
              disabled={!mayEdit || saving}
              maxLength={100}
            />
            <TextInput
              label="Tax identification number"
              value={draft.taxIdentificationNumber}
              onChange={set("taxIdentificationNumber")}
              disabled={!mayEdit || saving}
              maxLength={100}
            />
          </FormRow>
        </FormSection>

        <FormSection title="Contact">
          <FormRow columns={2}>
            <TextInput
              label="Email"
              value={draft.email}
              onChange={set("email")}
              type="email"
              inputMode="email"
              disabled={!mayEdit || saving}
              maxLength={254}
              error={errors.email ?? null}
            />
            <TextInput
              label="Phone"
              value={draft.phone}
              onChange={set("phone")}
              disabled={!mayEdit || saving}
              maxLength={50}
            />
          </FormRow>
        </FormSection>

        <FormSection title="Address">
          <FormRow columns={1}>
            <TextArea
              label="Company address"
              value={draft.address}
              onChange={set("address")}
              disabled={!mayEdit || saving}
              rows={4}
              maxLength={2000}
              placeholder={"Street\nCity\nState or region\nCountry"}
              help="Printed as entered, so it suits any country's address format. Optional."
            />
          </FormRow>
        </FormSection>

        <FormSection title="Invoice branch details">
          <FormRow columns={1}>
            <SelectInput
              label="Branch shown on customer invoices"
              value={draft.invoiceBranchDisplay}
              onChange={(value) =>
                set("invoiceBranchDisplay")(
                  (value ?? "hidden") as Company["invoiceBranchDisplay"],
                )
              }
              disabled={!mayEdit || saving}
              options={[
                { value: "hidden", label: "Do not show branch" },
                { value: "name", label: "Show branch name" },
                {
                  value: "name_contact",
                  label: "Show branch name and contact details",
                },
              ]}
            />
          </FormRow>
        </FormSection>

        <FormSection title="Registration">
          <div className="settings__readouts">
            <div className="field document__readout">
              <span className="field__label">Country</span>
              <span className="document__readout-value">
                {query.data?.countryCode ?? "—"}
              </span>
              <span className="document__readout-note">
                Set when the company was created
              </span>
            </div>
            <div className="field document__readout">
              <span className="field__label">Currency</span>
              <span className="document__readout-value">
                {query.data?.currencyCode ?? "—"}
              </span>
              <span className="document__readout-note">
                The company's own currency
              </span>
            </div>
          </div>
        </FormSection>
      </div>
    </div>
  );
}
