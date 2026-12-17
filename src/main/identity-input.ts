// Shape checks for identity IPC arguments. The renderer validates for UX; the
// main process re-checks shapes before anything reaches the API, and the API
// remains authoritative.
import {
  INVITATION_TOKEN_PATTERN,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  type AcceptInvitationInput,
  type CreateCompanyInput,
  type SignInInput,
} from "../shared/identity.types";
import type { ApiError, Result } from "../shared/ipc.types";

export const INPUT_INVALID: ApiError = {
  code: "DESKTOP_INPUT_INVALID",
  message: "Please check your entries and try again.",
  status: null,
  kind: "validation",
  isNetworkError: false,
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const text = (value: unknown, min: number, max: number): string | null =>
  typeof value === "string" && value.length >= min && value.length <= max
    ? value
    : null;

const optionalText = (
  value: unknown,
  max: number,
): string | undefined | null =>
  value === undefined || value === ""
    ? undefined
    : (text(value, 1, max) ?? null);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseSignInInput(value: unknown): Result<SignInInput> {
  if (!isObject(value)) return { ok: false, error: INPUT_INVALID };
  const email = text(value.email, 3, 254);
  const password = text(value.password, 1, PASSWORD_MAX_LENGTH);
  if (!email || !password) return { ok: false, error: INPUT_INVALID };
  return { ok: true, data: { email: email.trim().toLowerCase(), password } };
}

export function parseCreateCompanyInput(
  value: unknown,
): Result<CreateCompanyInput> {
  if (!isObject(value)) return { ok: false, error: INPUT_INVALID };
  const organizationName = text(value.organizationName, 1, 200)?.trim();
  const countryCode = text(value.countryCode, 2, 2);
  const currencyCode = text(value.currencyCode, 3, 3);
  const firstName = text(value.firstName, 1, 100)?.trim();
  const lastName = optionalText(value.lastName, 100);
  const email = text(value.email, 3, 254);
  const password = text(
    value.password,
    PASSWORD_MIN_LENGTH,
    PASSWORD_MAX_LENGTH,
  );
  const setupToken = optionalText(value.setupToken, 43);
  if (
    !organizationName ||
    !countryCode ||
    !/^[A-Z]{2}$/.test(countryCode) ||
    !currencyCode ||
    !/^[A-Z]{3}$/.test(currencyCode) ||
    !firstName ||
    lastName === null ||
    !email ||
    !password ||
    setupToken === null ||
    (setupToken !== undefined && !INVITATION_TOKEN_PATTERN.test(setupToken))
  )
    return { ok: false, error: INPUT_INVALID };
  return {
    ok: true,
    data: {
      organizationName,
      countryCode,
      currencyCode,
      firstName,
      ...(lastName ? { lastName: lastName.trim() } : {}),
      email: email.trim().toLowerCase(),
      password,
      ...(setupToken ? { setupToken } : {}),
    },
  };
}

export function parseAcceptInvitationInput(
  value: unknown,
): Result<AcceptInvitationInput> {
  if (!isObject(value)) return { ok: false, error: INPUT_INVALID };
  const token = text(value.token, 43, 43);
  const firstName = optionalText(value.firstName, 100);
  const lastName = optionalText(value.lastName, 100);
  const password = optionalText(value.password, PASSWORD_MAX_LENGTH);
  if (
    !token ||
    !INVITATION_TOKEN_PATTERN.test(token) ||
    firstName === null ||
    lastName === null ||
    password === null ||
    (password !== undefined && password.length < PASSWORD_MIN_LENGTH)
  )
    return { ok: false, error: INPUT_INVALID };
  return {
    ok: true,
    data: {
      token,
      ...(firstName ? { firstName: firstName.trim() } : {}),
      ...(lastName ? { lastName: lastName.trim() } : {}),
      ...(password ? { password } : {}),
    },
  };
}

export function parseOrganizationId(value: unknown): Result<string> {
  return typeof value === "string" && UUID.test(value)
    ? { ok: true, data: value.toLowerCase() }
    : { ok: false, error: INPUT_INVALID };
}

export function parseInvitationToken(value: unknown): Result<string> {
  return typeof value === "string" && INVITATION_TOKEN_PATTERN.test(value)
    ? { ok: true, data: value }
    : { ok: false, error: INPUT_INVALID };
}
