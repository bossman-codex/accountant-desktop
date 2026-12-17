// Renderer-safe identity contract. Nothing here ever carries the raw session
// token, an invitation token echo, or a password. Shapes mirror the existing
// API (accountant-api identity module) exactly; nothing is invented.
import type { Result } from "./ipc.types";

export interface SafeUser {
  id: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
}

/** One active organization membership as returned by GET /auth/session. */
export interface Membership {
  id: string;
  name: string;
  currencyCode: string;
  /** Displayed only; never used for authorization decisions. */
  role: string;
  /** Authoritative permission identifiers from the API for this membership. */
  permissions: readonly string[];
  branchAccessMode?: "all" | "specific";
  branchIds?: readonly string[];
}

export type BootstrapState = "unprovisioned" | "provisioned" | "initialized";

/** GET /auth/bootstrap-status */
export interface BootstrapStatus {
  available: boolean;
  state: BootstrapState;
  requiresSetupCode: boolean;
}

/**
 * Desktop identity status. Exactly one applies at a time:
 * - checking:        stored session (if any) is being validated
 * - unavailable:     the API could not be reached before a session was validated
 * - unauthenticated: no valid session
 * - authenticated:   session validated; user and memberships loaded
 */
export type IdentityStatus =
  "checking" | "unavailable" | "unauthenticated" | "authenticated";

export type IdentityNoticeKind =
  | "session-expired"
  | "session-revoked"
  | "user-inactive"
  | "session-invalid"
  | "signed-out"
  | "signed-out-offline"
  | "organization-lost"
  | "company-created";

/** Human-readable notice shown on the next screen after a state change. */
export interface IdentityNotice {
  kind: IdentityNoticeKind;
  message: string;
}

export interface IdentitySnapshot {
  /** Monotonic; late responses with a lower version are discarded. */
  version: number;
  status: IdentityStatus;
  user: SafeUser | null;
  memberships: Membership[];
  activeOrganizationId: string | null;
  expiresAt: string | null;
  notice: IdentityNotice | null;
  /** Known while unauthenticated; null when the status could not be fetched. */
  bootstrap: BootstrapStatus | null;
  /** Human-readable reason while status is "unavailable". */
  unavailableReason: string | null;
}

export interface SignInInput {
  email: string;
  password: string;
}

/** POST /auth/bootstrap */
export interface CreateCompanyInput {
  organizationName: string;
  countryCode: string;
  currencyCode: string;
  firstName: string;
  lastName?: string;
  email: string;
  password: string;
  /** Only when bootstrap-status reported requiresSetupCode. */
  setupToken?: string;
}

/** POST /auth/invitations/accept */
export interface AcceptInvitationInput {
  token: string;
  firstName?: string;
  lastName?: string;
  password?: string;
}

export interface IdentityApi {
  /** Current snapshot; triggers the one-time startup validation. */
  getState(): Promise<IdentitySnapshot>;
  bootstrapStatus(): Promise<Result<BootstrapStatus>>;
  signIn(input: SignInInput): Promise<Result<IdentitySnapshot>>;
  createCompany(
    input: CreateCompanyInput,
  ): Promise<Result<{ initialized: true }>>;
  acceptInvitation(
    input: AcceptInvitationInput,
  ): Promise<Result<{ accepted: true }>>;
  signOut(): Promise<Result<IdentitySnapshot>>;
  selectOrganization(organizationId: string): Promise<Result<IdentitySnapshot>>;
  /** Re-validates the stored session (retry after the API was unavailable). */
  refresh(): Promise<Result<IdentitySnapshot>>;
  /** Push channel for centrally detected changes such as session expiry. */
  subscribe(listener: (snapshot: IdentitySnapshot) => void): () => void;
}

export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 128;
export const INVITATION_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
