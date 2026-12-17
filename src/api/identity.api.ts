// Typed wrappers for the existing identity routes. Response guards accept only
// the documented shapes; the raw session token is returned solely from
// signIn() and only to the main-process IdentityManager.
import type {
  AcceptInvitationInput,
  BootstrapStatus,
  CreateCompanyInput,
  Membership,
  SafeUser,
  SignInInput,
} from "../shared/identity.types";
import type { ApiClient } from "./client";

export interface SessionData {
  user: SafeUser;
  expiresAt: string;
  organizations: Membership[];
}

export interface LoginData extends SessionData {
  token: string;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const isString = (value: unknown): value is string => typeof value === "string";

const nullableString = (value: unknown): value is string | null =>
  value === null || typeof value === "string";

function data(value: unknown): unknown {
  if (!isObject(value) || !("data" in value))
    throw new Error("Missing data envelope");
  return value.data;
}

function parseUser(value: unknown): SafeUser {
  if (
    !isObject(value) ||
    !isString(value.id) ||
    !isString(value.email) ||
    !nullableString(value.firstName ?? null) ||
    !nullableString(value.lastName ?? null)
  )
    throw new Error("Invalid user");
  return {
    id: value.id,
    email: value.email,
    firstName: (value.firstName as string | null | undefined) ?? null,
    lastName: (value.lastName as string | null | undefined) ?? null,
  };
}

function parseMembership(value: unknown): Membership {
  if (
    !isObject(value) ||
    !isString(value.id) ||
    !isString(value.name) ||
    !isString(value.currencyCode) ||
    !isString(value.role) ||
    !Array.isArray(value.permissions) ||
    !value.permissions.every(isString)
  )
    throw new Error("Invalid membership");
  return {
    id: value.id,
    name: value.name,
    currencyCode: value.currencyCode,
    role: value.role,
    permissions: Object.freeze([...(value.permissions as string[])]),
    branchAccessMode:
      value.branchAccessMode === "specific" ? "specific" : "all",
    branchIds: Object.freeze(
      Array.isArray(value.branchIds) ? value.branchIds.filter(isString) : [],
    ),
  };
}

function parseSession(value: unknown): SessionData {
  const payload = data(value);
  if (
    !isObject(payload) ||
    !isString(payload.expiresAt) ||
    !Array.isArray(payload.organizations)
  )
    throw new Error("Invalid session");
  return {
    user: parseUser(payload.user),
    expiresAt: payload.expiresAt,
    organizations: payload.organizations.map(parseMembership),
  };
}

export function parseBootstrapStatus(value: unknown): BootstrapStatus {
  const payload = data(value);
  if (
    !isObject(payload) ||
    typeof payload.available !== "boolean" ||
    typeof payload.requiresSetupCode !== "boolean" ||
    !["unprovisioned", "provisioned", "initialized"].includes(
      String(payload.state),
    )
  )
    throw new Error("Invalid bootstrap status");
  return {
    available: payload.available,
    state: payload.state as BootstrapStatus["state"],
    requiresSetupCode: payload.requiresSetupCode,
  };
}

/** GET /auth/bootstrap-status (public). */
export const bootstrapStatus = (client: ApiClient) =>
  client.request("/auth/bootstrap-status", parseBootstrapStatus, {
    auth: "none",
  });

/** POST /auth/login (public). The token is for the main process only. */
export const login = (client: ApiClient, input: SignInInput) =>
  client.request(
    "/auth/login",
    (value): LoginData => {
      const payload = data(value);
      if (!isObject(payload) || !isString(payload.token))
        throw new Error("Invalid login");
      return { ...parseSession(value), token: payload.token };
    },
    {
      method: "POST",
      body: { email: input.email, password: input.password },
      auth: "none",
    },
  );

/** GET /auth/session (session-bound). */
export const currentSession = (client: ApiClient) =>
  client.request("/auth/session", parseSession, { auth: "session" });

/** POST /auth/logout (session-bound). */
export const logout = (client: ApiClient) =>
  client.request(
    "/auth/logout",
    (value) => {
      const payload = data(value);
      if (!isObject(payload) || payload.loggedOut !== true)
        throw new Error("Invalid logout");
      return { loggedOut: true as const };
    },
    { method: "POST", auth: "session" },
  );

/** POST /auth/bootstrap (public, loopback only on the API side). */
export const bootstrap = (client: ApiClient, input: CreateCompanyInput) =>
  client.request(
    "/auth/bootstrap",
    (value) => {
      const payload = data(value);
      if (!isObject(payload) || payload.initialized !== true)
        throw new Error("Invalid bootstrap");
      return { initialized: true as const };
    },
    {
      method: "POST",
      auth: "none",
      body: {
        email: input.email,
        password: input.password,
        firstName: input.firstName,
        ...(input.lastName ? { lastName: input.lastName } : {}),
        organizationName: input.organizationName,
        countryCode: input.countryCode,
        currencyCode: input.currencyCode,
        ...(input.setupToken ? { setupToken: input.setupToken } : {}),
      },
    },
  );

/**
 * POST /auth/invitations/accept. The session is attached when signed in (the
 * API requires the invited existing user to be signed in) but a 401 here is
 * an ordinary outcome, not a session invalidation.
 */
export const acceptInvitation = (
  client: ApiClient,
  input: AcceptInvitationInput,
) =>
  client.request(
    "/auth/invitations/accept",
    (value) => {
      const payload = data(value);
      if (!isObject(payload) || payload.accepted !== true)
        throw new Error("Invalid acceptance");
      return { accepted: true as const };
    },
    {
      method: "POST",
      auth: "optional",
      body: {
        token: input.token,
        ...(input.firstName ? { firstName: input.firstName } : {}),
        ...(input.lastName ? { lastName: input.lastName } : {}),
        ...(input.password ? { password: input.password } : {}),
      },
    },
  );
