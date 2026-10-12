import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "../../components/Button";
import { InlineNotice } from "../../components/InlineNotice";
import { describeIdentityError } from "../../app/identity-errors";
import { useIdentity } from "../../app/identity";
import { PasswordInput } from "../../ui/PasswordInput";
import { TextInput } from "../../ui/TextInput";

export interface SignInFormProps {
  /** Prefilled after Create Company Account or an accepted invitation. */
  initialEmail?: string;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * POST /auth/login through the fixed identity bridge. Enter submits; a pending
 * request disables the button; failures use the API's generic wording and
 * keep the email while clearing the password.
 */
export function SignInForm({ initialEmail = "" }: SignInFormProps) {
  const { signIn, dismissNotice } = useIdentity();
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<{ email?: string; password?: string }>(
    {},
  );
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const inFlight = useRef(false);
  const [refocus, setRefocus] = useState(false);

  useEffect(() => {
    (initialEmail ? passwordRef : emailRef).current?.focus();
  }, [initialEmail]);

  // Controls are disabled while pending; focus the password once they are enabled again.
  useEffect(() => {
    if (!pending && refocus) {
      setRefocus(false);
      passwordRef.current?.focus();
    }
  }, [pending, refocus]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (inFlight.current) return;
    const next: { email?: string; password?: string } = {};
    if (!EMAIL.test(email.trim())) next.email = "Enter your email address.";
    if (password === "") next.password = "Enter your password.";
    setErrors(next);
    setFailure(null);
    if (next.email) return emailRef.current?.focus();
    if (next.password) return passwordRef.current?.focus();
    inFlight.current = true;
    setPending(true);
    dismissNotice();
    const result = await signIn({
      email: email.trim().toLowerCase(),
      password,
    });
    inFlight.current = false;
    setPending(false);
    if (!result.ok) {
      setFailure(describeIdentityError(result.error));
      setPassword("");
      setRefocus(true);
    }
  };

  return (
    <form className="identity-form" onSubmit={submit} noValidate>
      {failure ? <InlineNotice tone="danger" title={failure} /> : null}
      <TextInput
        label="Email"
        value={email}
        onChange={(value) => {
          setEmail(value);
          if (errors.email)
            setErrors((current) => ({ ...current, email: undefined }));
        }}
        error={errors.email}
        required
        inputRef={emailRef}
        autoComplete="username"
        inputMode="email"
        disabled={pending}
      />
      <PasswordInput
        label="Password"
        value={password}
        onChange={(value) => {
          setPassword(value);
          if (errors.password)
            setErrors((current) => ({ ...current, password: undefined }));
        }}
        error={errors.password}
        required
        autoComplete="current-password"
        inputRef={passwordRef}
        disabled={pending}
      />
      <div className="identity-form__actions">
        <Button type="submit" variant="primary" disabled={pending}>
          {pending ? "Signing in…" : "Sign in"}
        </Button>
      </div>
    </form>
  );
}
