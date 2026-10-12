import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "../../components/Button";
import { InlineNotice } from "../../components/InlineNotice";
import { describeInvitationError } from "../../app/identity-errors";
import { useIdentity } from "../../app/identity";
import {
  INVITATION_TOKEN_PATTERN,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
} from "../../../shared/identity.types";
import { PasswordInput } from "../../ui/PasswordInput";
import { TextInput } from "../../ui/TextInput";

export interface AcceptInvitationFormProps {
  /**
   * "new-user": unauthenticated; the invited person creates credentials.
   * "existing-user": signed in; only the invitation code is needed.
   */
  mode: "new-user" | "existing-user";
  onAccepted: () => void;
  /** Renders a Cancel button (used when the form lives in a dialog). */
  onCancel?: () => void;
}

type FieldName = "token" | "firstName" | "password" | "confirm";

/**
 * POST /auth/invitations/accept. The invitation code is a secret: it is sent
 * once, never echoed back, logged or stored. Outcomes the API defines —
 * invalid/revoked, already used, expired, identity required, existing user
 * must sign in, membership exists — map to product wording.
 */
export function AcceptInvitationForm({
  mode,
  onAccepted,
  onCancel,
}: AcceptInvitationFormProps) {
  const { acceptInvitation } = useIdentity();
  const [token, setToken] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<Partial<Record<FieldName, string>>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false);
  const tokenRef = useRef<HTMLInputElement>(null);
  const firstNameRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const confirmRef = useRef<HTMLInputElement>(null);
  const [refocus, setRefocus] = useState(false);

  useEffect(() => {
    if (!pending && refocus) {
      setRefocus(false);
      tokenRef.current?.focus();
    }
  }, [pending, refocus]);

  const clear = (field: FieldName) =>
    setErrors((current) =>
      current[field] ? { ...current, [field]: undefined } : current,
    );

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (inFlight.current) return;
    const next: Partial<Record<FieldName, string>> = {};
    const code = token.trim();
    if (!INVITATION_TOKEN_PATTERN.test(code))
      next.token = "Enter the invitation code exactly as it was sent.";
    if (mode === "new-user") {
      if (firstName.trim() === "") next.firstName = "Enter your first name.";
      if (
        password.length < PASSWORD_MIN_LENGTH ||
        password.length > PASSWORD_MAX_LENGTH
      )
        next.password = `Use ${PASSWORD_MIN_LENGTH} to ${PASSWORD_MAX_LENGTH} characters.`;
      if (confirm !== password) next.confirm = "Passwords do not match.";
    }
    setErrors(next);
    setFailure(null);
    if (next.token) return tokenRef.current?.focus();
    if (next.firstName) return firstNameRef.current?.focus();
    if (next.password) return passwordRef.current?.focus();
    if (next.confirm) return confirmRef.current?.focus();
    inFlight.current = true;
    setPending(true);
    const result = await acceptInvitation(
      mode === "new-user"
        ? {
            token: code,
            firstName: firstName.trim(),
            ...(lastName.trim() ? { lastName: lastName.trim() } : {}),
            password,
          }
        : { token: code },
    );
    inFlight.current = false;
    setPending(false);
    setToken("");
    setPassword("");
    setConfirm("");
    if (result.ok) {
      onAccepted();
      return;
    }
    setFailure(describeInvitationError(result.error));
    setRefocus(true);
  };

  return (
    <form className="identity-form" onSubmit={submit} noValidate>
      {failure ? <InlineNotice tone="danger" title={failure} /> : null}
      <TextInput
        label="Invitation code"
        value={token}
        onChange={(value) => {
          setToken(value);
          clear("token");
        }}
        help={
          mode === "new-user"
            ? "Paste the code from your invitation. If you already have an account, sign in first and accept it from the user menu."
            : "Paste the code from your invitation. The invitation must be addressed to your email."
        }
        error={errors.token}
        required
        maxLength={43}
        inputRef={tokenRef}
        disabled={pending}
      />
      {mode === "new-user" ? (
        <>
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
              inputRef={firstNameRef}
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
            inputRef={passwordRef}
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
            inputRef={confirmRef}
            disabled={pending}
          />
        </>
      ) : null}
      <div className="identity-form__actions">
        {onCancel ? (
          <Button
            type="button"
            variant="secondary"
            onClick={onCancel}
            disabled={pending}
          >
            Cancel
          </Button>
        ) : null}
        <Button type="submit" variant="primary" disabled={pending}>
          {pending ? "Accepting…" : "Accept invitation"}
        </Button>
      </div>
    </form>
  );
}
