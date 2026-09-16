import { useEffect, useRef, useState, type FormEvent } from "react";
import type { ApiError, Result } from "../../shared/ipc.types";
import { Button } from "../components/Button";
import { InlineNotice } from "../components/InlineNotice";
import { Dialog } from "../ui/Dialog";
import { TextArea } from "../ui/TextArea";
import { TextInput } from "../ui/TextInput";
import { describeMasterDataError } from "./errors";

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
  /** Resolve ok to close; an error is shown in the dialog. */
  onSubmit: (values: PartyValues) => Promise<Result<unknown>>;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EMPTY: PartyValues = { code: "", name: "", email: "", phone: "", address: "", taxIdentificationNumber: "" };
const CODE_CONFLICTS = new Set(["CUSTOMER_CODE_EXISTS", "SUPPLIER_CODE_EXISTS"]);

/**
 * Compact create/edit dialog for a customer or supplier. Only the API's real
 * fields; code is set once at creation (the API has no code update). Enter
 * submits, the pending state blocks duplicate submits, and the dialog closes
 * only after the API confirms.
 */
export function PartyEditor({ noun, addressLabel, mode, open, initial, onClose, onSubmit }: PartyEditorProps) {
  const [values, setValues] = useState<PartyValues>({ ...EMPTY, ...initial });
  const [errors, setErrors] = useState<Partial<Record<keyof PartyValues, string>>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false);
  const codeRef = useRef<HTMLInputElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setValues({ ...EMPTY, ...initial });
      setErrors({});
      setFailure(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const set = (field: keyof PartyValues) => (value: string) => {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => (current[field] ? { ...current, [field]: undefined } : current));
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (inFlight.current) return;
    const next: Partial<Record<keyof PartyValues, string>> = {};
    if (mode === "create" && values.code.trim() === "") next.code = `Enter a ${noun} code.`;
    if (values.code.trim().length > 50) next.code = "Use at most 50 characters.";
    if (values.name.trim() === "") next.name = "Enter a name.";
    if (values.email.trim() !== "" && !EMAIL.test(values.email.trim())) next.email = "Enter a valid email address, or leave it empty.";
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
    });
    inFlight.current = false;
    setPending(false);
    if (result.ok) return;
    const error: ApiError = result.error;
    if (CODE_CONFLICTS.has(error.code)) {
      setErrors({ code: describeMasterDataError(error) });
      codeRef.current?.focus();
      return;
    }
    setFailure(describeMasterDataError(error));
  };

  const title = mode === "create" ? `New ${noun}` : `Edit ${noun}`;
  return (
    <Dialog open={open} onClose={pending ? () => undefined : onClose} title={title} size="md" closeOnEscape={!pending} dismissible>
      <form className="identity-form" onSubmit={submit} noValidate>
        {failure ? <InlineNotice tone="danger" title={failure} /> : null}
        <div className="field-row field-row--pair">
          <TextInput
            label={`${noun === "customer" ? "Customer" : "Supplier"} code`}
            value={values.code}
            onChange={set("code")}
            required={mode === "create"}
            disabled={pending || mode === "edit"}
            maxLength={50}
            error={errors.code}
            help={mode === "edit" ? "Codes cannot be changed after creation." : undefined}
            inputRef={codeRef}
          />
          <TextInput label="Name" value={values.name} onChange={set("name")} required disabled={pending} maxLength={200} error={errors.name} inputRef={nameRef} />
        </div>
        <div className="field-row field-row--pair">
          <TextInput label="Email" value={values.email} onChange={set("email")} type="email" inputMode="email" disabled={pending} maxLength={254} error={errors.email} inputRef={emailRef} />
          <TextInput label="Phone" value={values.phone} onChange={set("phone")} disabled={pending} maxLength={50} />
        </div>
        <TextArea label={addressLabel} value={values.address} onChange={set("address")} disabled={pending} maxLength={2000} rows={3} />
        <TextInput label="Tax identification number" value={values.taxIdentificationNumber} onChange={set("taxIdentificationNumber")} disabled={pending} maxLength={100} />
        <div className="identity-form__actions">
          <Button type="button" variant="secondary" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={pending}>
            {pending ? "Saving…" : mode === "create" ? `Create ${noun}` : "Save changes"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
