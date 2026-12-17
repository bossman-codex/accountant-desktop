import { useEffect, useRef, useState, type FormEvent } from "react";
import type { ApiError, Result } from "../../shared/ipc.types";
import { Button } from "../components/Button";
import { InlineNotice } from "../components/InlineNotice";
import { Dialog } from "../ui/Dialog";
import { TextArea } from "../ui/TextArea";
import { TextInput } from "../ui/TextInput";
import { FormActions, FormRow, FormSection } from "../ui/form/FormLayout";
import { useUnsavedGuard } from "../ui/form/hooks";
import { describeMasterDataError } from "./errors";
import {
  isVersionConflict,
  useEditSnapshot,
  VersionConflictNotice,
} from "./version-conflict";

/** Fields shared by customers and suppliers, using the API's field limits. */
export interface PartyValues {
  code: string;
  name: string;
  email: string;
  phone: string;
  address: string;
  taxIdentificationNumber: string;
}

export interface PartyEditorProps {
  /** Wording only; the caller maps values to the customer or supplier API. */
  noun: "customer" | "supplier";
  addressLabel: string;
  mode: "create" | "edit";
  open: boolean;
  initial?: Partial<PartyValues>;
  onClose: () => void;
  /** The record's save counter when editing; sent back with the save. */
  version?: number;
  /** Refetch the record quietly (after a save was refused as outdated). */
  onRefresh?: () => void;
  /** Resolve ok to close; an error is shown in the dialog. */
  onSubmit: (
    values: PartyValues,
    version: number | undefined,
  ) => Promise<Result<unknown>>;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EMPTY: PartyValues = {
  code: "",
  name: "",
  email: "",
  phone: "",
  address: "",
  taxIdentificationNumber: "",
};
const CODE_CONFLICTS = new Set([
  "CUSTOMER_CODE_EXISTS",
  "SUPPLIER_CODE_EXISTS",
]);

/**
 * Structured create/edit form for a customer or supplier, shown in a dialog
 * over the table it was opened from (docs/ui-architecture.md). Only the API's
 * real fields; the code is set once at creation (the API has no code update).
 * Enter submits, the pending state blocks duplicate submits, the dialog closes
 * only after the API confirms, and leaving with unsaved edits asks first.
 */
export function PartyEditor({
  noun,
  addressLabel,
  mode,
  open,
  initial,
  version,
  onClose,
  onRefresh,
  onSubmit,
}: PartyEditorProps) {
  // The form starts from the record as it was when the dialog opened; live
  // refreshes of the record behind it never overwrite what is being typed.
  const snapshot = useEditSnapshot(
    open,
    { ...EMPTY, ...initial, version },
    onRefresh,
  );
  const [values, setValues] = useState<PartyValues>({ ...EMPTY, ...initial });
  const [errors, setErrors] = useState<
    Partial<Record<keyof PartyValues, string>>
  >({});
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false);
  const codeRef = useRef<HTMLInputElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      const from = snapshot.base ?? EMPTY;
      setValues({
        code: from.code,
        name: from.name,
        email: from.email,
        phone: from.phone,
        address: from.address,
        taxIdentificationNumber: from.taxIdentificationNumber,
      });
      setErrors({});
      setFailure(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, snapshot.base]);

  const base: PartyValues = snapshot.base ?? EMPTY;
  const dirty = (Object.keys(EMPTY) as (keyof PartyValues)[]).some(
    (key) => values[key] !== (base[key] ?? ""),
  );
  const guard = useUnsavedGuard(dirty && !pending, {
    title: "Discard your changes?",
    description: `What you have entered for this ${noun} has not been saved and will be lost.`,
  });

  const set = (field: keyof PartyValues) => (value: string) => {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) =>
      current[field] ? { ...current, [field]: undefined } : current,
    );
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (inFlight.current) return;
    const next: Partial<Record<keyof PartyValues, string>> = {};
    if (values.code.trim().length > 50)
      next.code = "Use at most 50 characters.";
    if (values.name.trim() === "") next.name = "Enter a name.";
    if (values.email.trim() !== "" && !EMAIL.test(values.email.trim()))
      next.email = "Enter a valid email address, or leave it empty.";
    setErrors(next);
    setFailure(null);
    if (next.code) return codeRef.current?.focus();
    if (next.name) return nameRef.current?.focus();
    if (next.email) return emailRef.current?.focus();
    inFlight.current = true;
    setPending(true);
    const result = await onSubmit({
      code: values.code.trim(),
      name: values.name.trim(),
      email: values.email.trim(),
      phone: values.phone.trim(),
      address: values.address.trim(),
      taxIdentificationNumber: values.taxIdentificationNumber.trim(),
    }, snapshot.version);
    inFlight.current = false;
    setPending(false);
    if (result.ok) return;
    const error: ApiError = result.error;
    if (isVersionConflict(error)) return snapshot.markConflict();
    if (CODE_CONFLICTS.has(error.code)) {
      setErrors({ code: describeMasterDataError(error) });
      codeRef.current?.focus();
      return;
    }
    setFailure(describeMasterDataError(error));
  };

  const title = mode === "create" ? `New ${noun}` : `Edit ${noun}`;
  const partyLabel = noun === "customer" ? "Customer" : "Supplier";
  return (
    <Dialog
      open={open}
      onClose={pending ? () => undefined : () => guard.request(onClose)}
      title={title}
      size="md"
      closeOnEscape={!pending}
      dismissible
    >
      <form className="dialog-form" onSubmit={submit} noValidate>
        <FormSection title={`${partyLabel} information`}>
          <FormRow columns={2}>
            <TextInput
              label={`${partyLabel} code`}
              value={values.code}
              onChange={set("code")}
              disabled={pending || mode === "edit"}
              maxLength={50}
              error={errors.code}
              placeholder={
                mode === "create" ? "Assigned automatically" : undefined
              }
              help={
                mode === "edit"
                  ? "Codes cannot be changed after creation."
                  : "Leave empty and one is assigned. Enter your own only if this company already numbers its " +
                    noun +
                    "s."
              }
              inputRef={codeRef}
            />
            <TextInput
              label="Name"
              value={values.name}
              onChange={set("name")}
              required
              disabled={pending}
              maxLength={200}
              error={errors.name}
              inputRef={nameRef}
            />
          </FormRow>
          <FormRow columns={2}>
            <TextInput
              label="Tax identification number"
              value={values.taxIdentificationNumber}
              onChange={set("taxIdentificationNumber")}
              disabled={pending}
              maxLength={100}
            />
          </FormRow>
        </FormSection>
        <FormSection title="Contact">
          <FormRow columns={2}>
            <TextInput
              label="Email"
              value={values.email}
              onChange={set("email")}
              type="email"
              inputMode="email"
              disabled={pending}
              maxLength={254}
              error={errors.email}
              inputRef={emailRef}
            />
            <TextInput
              label="Phone"
              value={values.phone}
              onChange={set("phone")}
              disabled={pending}
              maxLength={50}
            />
          </FormRow>
          <FormRow columns={1}>
            <TextArea
              label={addressLabel}
              value={values.address}
              onChange={set("address")}
              disabled={pending}
              maxLength={2000}
              rows={3}
            />
          </FormRow>
        </FormSection>
        {snapshot.conflict ? (
          <VersionConflictNotice
            noun={noun}
            waiting={snapshot.waiting}
            onReload={snapshot.reload}
          />
        ) : failure ? (
          <InlineNotice tone="danger" title={failure} />
        ) : null}
        <FormActions>
          <Button
            type="button"
            variant="secondary"
            onClick={() => guard.request(onClose)}
            disabled={pending}
          >
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={pending}>
            {pending
              ? "Saving…"
              : mode === "create"
                ? `Create ${noun}`
                : "Save changes"}
          </Button>
        </FormActions>
      </form>
      {guard.dialog}
    </Dialog>
  );
}
