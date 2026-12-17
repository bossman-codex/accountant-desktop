import type { ApiClient, ClientSecurity } from "../api/client";
import { ApiClientError } from "../api/errors";
import {
  acceptInvitation as acceptInvitationRequest,
  bootstrap as bootstrapRequest,
  bootstrapStatus as bootstrapStatusRequest,
  currentSession,
  login,
  logout,
  type SessionData,
} from "../api/identity.api";
import type {
  AcceptInvitationInput,
  BootstrapStatus,
  CreateCompanyInput,
  IdentityNotice,
  IdentitySnapshot,
  Membership,
  SignInInput,
} from "../shared/identity.types";
import type { ApiError, Result } from "../shared/ipc.types";
import type { PreferenceStore, SessionStore } from "./session-store";

export interface IdentityDependencies {
  store: SessionStore;
  preferences: PreferenceStore;
  /** Push a new snapshot to the renderer. */
  emit: (snapshot: IdentitySnapshot) => void;
}

const INITIAL: IdentitySnapshot = {
  version: 0,
  status: "checking",
  user: null,
  memberships: [],
  activeOrganizationId: null,
  expiresAt: null,
  notice: null,
  bootstrap: null,
  unavailableReason: null,
};

function noticeForInvalidSession(code: string): IdentityNotice {
  switch (code) {
    case "AUTH_SESSION_EXPIRED":
      return {
        kind: "session-expired",
        message: "Your session has expired. Sign in again to continue.",
      };
    case "AUTH_SESSION_REVOKED":
      return {
        kind: "session-revoked",
        message: "Your session was ended. Sign in again to continue.",
      };
    case "USER_INACTIVE":
      return {
        kind: "user-inactive",
        message: "This account is inactive. Contact an administrator.",
      };
    default:
      return { kind: "session-invalid", message: "Sign in to continue." };
  }
}

function failure(error: unknown): Result<never> {
  if (error instanceof ApiClientError) return { ok: false, error: error.error };
  return {
    ok: false,
    error: {
      code: "DESKTOP_IDENTITY_ERROR",
      message: "The desktop could not complete the request.",
      status: null,
      kind: "malformed",
      isNetworkError: false,
    },
  };
}

/**
 * Single authority for desktop identity. Owns the raw session token (memory,
 * plus OS-encrypted storage), attaches it to API requests, validates it on
 * startup, reacts centrally to 401s, resolves the active organization from
 * real memberships and publishes renderer-safe snapshots. A generation
 * counter discards responses that belong to a superseded sign-in, sign-out
 * or organization switch.
 */
export class IdentityManager {
  private token: string | null = null;
  private snapshot: IdentitySnapshot = INITIAL;
  private generation = 0;
  private starting: Promise<IdentitySnapshot> | null = null;
  private client!: ApiClient;

  constructor(private readonly deps: IdentityDependencies) {}

  /** Bind the HTTP client after construction so its security hooks can point here. */
  attach(client: ApiClient): void {
    this.client = client;
  }

  /** Security hooks for the ApiClient: header injection and central 401 handling. */
  security(): ClientSecurity {
    return {
      headers: () => {
        if (!this.token) return {};
        const headers: Record<string, string> = {
          authorization: `Bearer ${this.token}`,
        };
        if (this.snapshot.activeOrganizationId)
          headers["x-organization-id"] = this.snapshot.activeOrganizationId;
        return headers;
      },
      unauthorized: (error) => this.invalidate(error),
    };
  }

  get state(): IdentitySnapshot {
    return this.snapshot;
  }

  /** Current snapshot, after the one-time startup validation has run. */
  async getState(): Promise<IdentitySnapshot> {
    if (!this.starting) this.starting = this.validateStoredSession();
    await this.starting;
    return this.snapshot;
  }

  async refresh(): Promise<Result<IdentitySnapshot>> {
    this.starting = this.validateStoredSession();
    return { ok: true, data: await this.starting };
  }

  async bootstrapStatus(): Promise<Result<BootstrapStatus>> {
    try {
      const status = await bootstrapStatusRequest(this.client);
      if (!this.isAuthenticated()) this.publish({ bootstrap: status });
      return { ok: true, data: status };
    } catch (error) {
      return failure(error);
    }
  }

  async signIn(input: SignInInput): Promise<Result<IdentitySnapshot>> {
    const generation = ++this.generation;
    try {
      const data = await login(this.client, input);
      if (generation !== this.generation)
        return { ok: true, data: this.snapshot };
      this.token = data.token;
      this.deps.store.write(data.token);
      this.applySession(
        data,
        this.deps.preferences.read().activeOrganizationId ?? null,
        null,
      );
      return { ok: true, data: this.snapshot };
    } catch (error) {
      return failure(error);
    }
  }

  async signOut(): Promise<Result<IdentitySnapshot>> {
    const generation = ++this.generation;
    let notice: IdentityNotice = {
      kind: "signed-out",
      message: "You have signed out.",
    };
    if (this.token) {
      try {
        await logout(this.client);
      } catch (error) {
        if (error instanceof ApiClientError && error.error.isNetworkError)
          notice = {
            kind: "signed-out-offline",
            message:
              "Signed out on this device. The accounting service could not confirm the sign-out.",
          };
        // A 401 here means the session was already gone; the hook has cleared it.
      }
    }
    if (generation !== this.generation)
      return { ok: true, data: this.snapshot };
    this.clearSession(notice);
    void this.loadBootstrap();
    return { ok: true, data: this.snapshot };
  }

  async selectOrganization(
    organizationId: string,
  ): Promise<Result<IdentitySnapshot>> {
    if (this.snapshot.status !== "authenticated")
      return failure(
        new ApiClientError({
          code: "AUTH_REQUIRED",
          message: "Sign in to continue.",
          status: 401,
          kind: "authentication",
          isNetworkError: false,
        }),
      );
    if (
      !this.snapshot.memberships.some(
        (membership) => membership.id === organizationId,
      )
    )
      return failure(
        new ApiClientError({
          code: "ORGANIZATION_ACCESS_DENIED",
          message: "You don't have access to that company.",
          status: 403,
          kind: "authentication",
          isNetworkError: false,
        }),
      );
    const generation = ++this.generation;
    // Switch immediately from known memberships, then reload memberships and
    // permissions from the API; a superseded switch never overwrites a newer one.
    this.deps.preferences.write({ activeOrganizationId: organizationId });
    this.publish({ activeOrganizationId: organizationId, notice: null });
    try {
      const session = await currentSession(this.client);
      if (generation !== this.generation)
        return { ok: true, data: this.snapshot };
      this.applySession(session, organizationId, null);
    } catch (error) {
      // Network failure keeps the last known memberships; 401 is handled centrally.
      if (!(error instanceof ApiClientError) || !error.error.isNetworkError)
        return failure(error);
    }
    return { ok: true, data: this.snapshot };
  }

  async createCompany(
    input: CreateCompanyInput,
  ): Promise<Result<{ initialized: true }>> {
    try {
      const data = await bootstrapRequest(this.client, input);
      this.publish({
        notice: {
          kind: "company-created",
          message:
            "Company created. Sign in with the owner email and password.",
        },
      });
      await this.loadBootstrap();
      return { ok: true, data };
    } catch (error) {
      return failure(error);
    }
  }

  async acceptInvitation(
    input: AcceptInvitationInput,
  ): Promise<Result<{ accepted: true }>> {
    try {
      const data = await acceptInvitationRequest(this.client, input);
      if (this.snapshot.status === "authenticated") {
        // The new membership should appear immediately.
        const generation = this.generation;
        try {
          const session = await currentSession(this.client);
          if (generation === this.generation)
            this.applySession(
              session,
              this.snapshot.activeOrganizationId,
              null,
            );
        } catch {
          // Membership list refresh is best-effort; a later refresh picks it up.
        }
      }
      return { ok: true, data };
    } catch (error) {
      return failure(error);
    }
  }

  // ---- internals ---------------------------------------------------------

  private async validateStoredSession(): Promise<IdentitySnapshot> {
    const generation = ++this.generation;
    const token = this.token ?? this.deps.store.read();
    if (!token) {
      this.clearSession(this.snapshot.notice);
      await this.loadBootstrap();
      return this.snapshot;
    }
    this.token = token;
    this.publish({ status: "checking", unavailableReason: null });
    try {
      const session = await currentSession(this.client);
      if (generation !== this.generation) return this.snapshot;
      this.applySession(
        session,
        this.deps.preferences.read().activeOrganizationId ?? null,
        null,
      );
    } catch (error) {
      if (generation !== this.generation) return this.snapshot;
      if (error instanceof ApiClientError && error.error.status === 401) {
        // The client hook already invalidated the session.
        await this.loadBootstrap();
      } else {
        // Network, timeout or server failure: keep the stored session and wait.
        this.publish({
          status: "unavailable",
          unavailableReason:
            error instanceof ApiClientError && error.error.isNetworkError
              ? "The desktop could not reach the accounting service at the configured address."
              : "The accounting service responded unexpectedly.",
        });
      }
    }
    return this.snapshot;
  }

  private isAuthenticated(): boolean {
    return this.snapshot.status === "authenticated";
  }

  private async loadBootstrap(): Promise<void> {
    if (this.isAuthenticated()) return;
    try {
      const status = await bootstrapStatusRequest(this.client);
      if (!this.isAuthenticated()) this.publish({ bootstrap: status });
    } catch {
      if (!this.isAuthenticated()) this.publish({ bootstrap: null });
    }
  }

  /** Central 401 handling for session-bound requests. */
  private invalidate(error: ApiError): void {
    if (!this.token) return;
    this.generation += 1;
    this.clearSession(noticeForInvalidSession(error.code));
    void this.loadBootstrap();
  }

  private clearSession(notice: IdentityNotice | null): void {
    this.token = null;
    this.deps.store.clear();
    this.publish({
      status: "unauthenticated",
      user: null,
      memberships: [],
      activeOrganizationId: null,
      expiresAt: null,
      notice,
      unavailableReason: null,
    });
  }

  private applySession(
    session: SessionData,
    preferredOrganizationId: string | null,
    notice: IdentityNotice | null,
  ): void {
    const memberships = session.organizations;
    const previous = this.snapshot.activeOrganizationId;
    const active = resolveActiveOrganization(
      [preferredOrganizationId, previous],
      memberships,
    );
    let nextNotice = notice;
    if (
      previous &&
      active !== previous &&
      this.snapshot.status === "authenticated"
    ) {
      const lost =
        this.snapshot.memberships.find((m) => m.id === previous)?.name ??
        "that company";
      const replacement = memberships.find((m) => m.id === active)?.name;
      nextNotice = {
        kind: "organization-lost",
        message: replacement
          ? `You no longer have access to ${lost}. Showing ${replacement} instead.`
          : `You no longer have access to ${lost}.`,
      };
    }
    if (active) this.deps.preferences.write({ activeOrganizationId: active });
    this.publish({
      status: "authenticated",
      user: session.user,
      memberships,
      activeOrganizationId: active,
      expiresAt: session.expiresAt,
      notice: nextNotice,
      bootstrap: null,
      unavailableReason: null,
    });
  }

  private publish(changes: Partial<Omit<IdentitySnapshot, "version">>): void {
    this.snapshot = {
      ...this.snapshot,
      ...changes,
      version: this.snapshot.version + 1,
    };
    this.deps.emit(this.snapshot);
  }
}

/**
 * Deterministic policy: the first candidate that is still an active
 * membership wins; otherwise the API's first membership (ordered by name);
 * null when the user has no active memberships.
 */
export function resolveActiveOrganization(
  candidates: readonly (string | null)[],
  memberships: readonly Membership[],
): string | null {
  for (const candidate of candidates)
    if (
      candidate &&
      memberships.some((membership) => membership.id === candidate)
    )
      return candidate;
  return memberships[0]?.id ?? null;
}
