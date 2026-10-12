import { useMemo, useRef, useState, type FormEvent } from "react";
import { Button } from "../../components/Button";
import { InlineNotice } from "../../components/InlineNotice";
import { describeIdentityError } from "../../app/identity-errors";
import { useIdentity } from "../../app/identity";
import { countries } from "../../data/countries";
import {
  INVITATION_TOKEN_PATTERN,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  type BootstrapStatus,
} from "../../../shared/identity.types";
import { EntityPicker, type EntityOption } from "../../ui/EntityPicker";
import { PasswordInput } from "../../ui/PasswordInput";
import { TextInput } from "../../ui/TextInput";

export interface CreateCompanyFormProps {
  bootstrap: BootstrapStatus;
  /** Called with the owner email once the API confirms initialization. */
  onCreated: (email: string) => void;
}

type FieldName =
  | "organizationName"
  | "countryCode"
  | "currencyCode"
  | "firstName"
  | "email"
  | "password"
  | "confirm"
  | "setupToken";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const countryOptions: EntityOption[] = countries.map((country) => ({
  id: country.code,
  label: country.name,
  secondary: country.code,
}));

/**
 * First-company setup (POST /auth/bootstrap). Only the API's real fields are
 * collected: company name, country, currency, owner name and email, password,
 * and a setup code solely when bootstrap-status reports requiresSetupCode.
 * The API does not sign the owner in; on success the Sign in form is shown.
 */
export function CreateCompanyForm({
  bootstrap,
  onCreated,
}: CreateCompanyFormProps) {
  const { createCompany } = useIdentity();
  const [organizationName, setOrganizationName] = useState("");
  const [countryCode, setCountryCode] = useState<string | null>(null);
  const [currencyCode, setCurrencyCode] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [setupToken, setSetupToken] = useState("");
  const [errors, setErrors] = useState<Partial<Record<FieldName, string>>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false);
  const refs = useMemo(
    () => ({
      organizationName: { current: null as HTMLInputElement | null },
      countryCode: { current: null as HTMLInputElement | null },
      currencyCode: { current: null as HTMLInputElement | null },
      firstName: { current: null as HTMLInputElement | null },
      email: { current: null as HTMLInputElement | null },
      password: { current: null as HTMLInputElement | null },
      confirm: { current: null as HTMLInputElement | null },
      setupToken: { current: null as HTMLInputElement | null },
    }),
    [],
  );

  const clear = (field: FieldName) =>
    setErrors((current) =>
      current[field] ? { ...current, [field]: undefined } : current,
    );

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (inFlight.current) return;
    const next: Partial<Record<FieldName, string>> = {};
    if (organizationName.trim() === "")
      next.organizationName = "Enter the company name.";
    if (!countryCode) next.countryCode = "Choose the country.";
    if (!/^[A-Z]{3}$/.test(currencyCode))
      next.currencyCode = "Enter a three-letter currency code.";
    if (firstName.trim() === "") next.firstName = "Enter your first name.";
    if (!EMAIL.test(email.trim())) next.email = "Enter a valid email address.";
    if (
      password.length < PASSWORD_MIN_LENGTH ||
      password.length > PASSWORD_MAX_LENGTH
    )
      next.password = `Use ${PASSWORD_MIN_LENGTH} to ${PASSWORD_MAX_LENGTH} characters.`;
    if (confirm !== password) next.confirm = "Passwords do not match.";
    if (
      bootstrap.requiresSetupCode &&
      !INVITATION_TOKEN_PATTERN.test(setupToken.trim())
    )
      next.setupToken = "Enter the one-time setup code exactly as issued.";
    setErrors(next);
    setFailure(null);
    const first = (Object.keys(next) as FieldName[])[0];
    if (first) {
      refs[first].current?.focus();
      return;
    }
    inFlight.current = true;
    setPending(true);
    const result = await createCompany({
      organizationName: organizationName.trim(),
      countryCode: countryCode!,
      currencyCode,
      firstName: firstName.trim(),
      ...(lastName.trim() ? { lastName: lastName.trim() } : {}),
      email: email.trim().toLowerCase(),
      password,
      ...(bootstrap.requiresSetupCode ? { setupToken: setupToken.trim() } : {}),
    });
    inFlight.current = false;
    setPending(false);
    if (result.ok) {
      onCreated(email.trim().toLowerCase());
      return;
    }
    setFailure(describeIdentityError(result.error));
    setPassword("");
    setConfirm("");
    if (bootstrap.requiresSetupCode) setSetupToken("");
  };

  return (
    <form className="identity-form" onSubmit={submit} noValidate>
      {failure ? <InlineNotice tone="danger" title={failure} /> : null}

      <fieldset className="identity-fieldset">
        <legend className="identity-fieldset__legend">Company details</legend>
        <TextInput
          label="Company name"
          value={organizationName}
          onChange={(value) => {
            setOrganizationName(value);
            clear("organizationName");
          }}
          error={errors.organizationName}
          required
          maxLength={200}
          inputRef={refs.organizationName}
          disabled={pending}
        />
        <div className="field-row field-row--pair">
          <EntityPicker
            label="Country"
            value={countryCode}
            options={countryOptions}
            onChange={(id) => {
              setCountryCode(id);
              clear("countryCode");
              const match = countries.find((country) => country.code === id);
              if (match) {
                setCurrencyCode(match.currency);
                clear("currencyCode");
              }
            }}
            placeholder="Search countries"
            error={errors.countryCode}
            required
            inputRef={refs.countryCode}
            disabled={pending}
          />
          <TextInput
            label="Currency code"
            value={currencyCode}
            onChange={(value) => {
              setCurrencyCode(value.toUpperCase().slice(0, 3));
              clear("currencyCode");
            }}
            help="Filled from the country; adjust if the books use another currency."
            error={errors.currencyCode}
            required
            maxLength={3}
            inputRef={refs.currencyCode}
            disabled={pending}
          />
        </div>
      </fieldset>

      <fieldset className="identity-fieldset">
        <legend className="identity-fieldset__legend">Owner details</legend>
        <div className="field-row field-row--pair">
          <TextInput
            label="First name"
            value={firstName}
            onChange={(value) => {
              setFirstName(value);
              clear("firstName");
            }}
            error={errors.firstName}
            required
            maxLength={100}
            autoComplete="given-name"
            inputRef={refs.firstName}
            disabled={pending}
          />
          <TextInput
            label="Last name"
            value={lastName}
            onChange={setLastName}
            maxLength={100}
            autoComplete="family-name"
            disabled={pending}
          />
        </div>
        <TextInput
          label="Email"
          value={email}
          onChange={(value) => {
            setEmail(value);
            clear("email");
          }}
          error={errors.email}
          required
          type="email"
          autoComplete="username"
          inputMode="email"
          inputRef={refs.email}
          disabled={pending}
        />
      </fieldset>

      <fieldset className="identity-fieldset">
        <legend className="identity-fieldset__legend">Security</legend>
        <PasswordInput
          label="Password"
          value={password}
          onChange={(value) => {
            setPassword(value);
            clear("password");
          }}
          help={`At least ${PASSWORD_MIN_LENGTH} characters.`}
          error={errors.password}
          required
          autoComplete="new-password"
          inputRef={refs.password}
          disabled={pending}
        />
        <PasswordInput
          label="Confirm password"
          value={confirm}
          onChange={(value) => {
            setConfirm(value);
            clear("confirm");
          }}
          error={errors.confirm}
          required
          autoComplete="new-password"
          inputRef={refs.confirm}
          disabled={pending}
        />
        {bootstrap.requiresSetupCode ? (
          <TextInput
            label="One-time setup code"
            value={setupToken}
            onChange={(value) => {
              setSetupToken(value);
              clear("setupToken");
            }}
            help="Issued by the operator who provisioned this installation."
            error={errors.setupToken}
            required
            maxLength={43}
            inputRef={refs.setupToken}
            disabled={pending}
          />
        ) : null}
      </fieldset>

      <div className="identity-form__actions">
        <Button type="submit" variant="primary" disabled={pending}>
          {pending ? "Creating…" : "Create company account"}
        </Button>
      </div>
    </form>
  );
}
