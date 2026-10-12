import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type {
  AcceptInvitationInput,
  BootstrapStatus,
  CreateCompanyInput,
  IdentityApi,
  IdentitySnapshot,
  Membership,
  SignInInput,
} from "../../shared/identity.types";
import type { Result } from "../../shared/ipc.types";

/**
 * The one desktop identity state. The main process owns the truth (and the
 * token); the renderer holds the latest renderer-safe snapshot and exposes
 * actions plus derived facts such as the active membership and `can()`.
 */
export interface IdentityContextValue {
  /** null until the main process has answered the first getState(). */
  snapshot: IdentitySnapshot | null;
  /** Whether the bridge itself is unavailable (preload failure). */
  bridgeMissing: boolean;
  activeMembership: Membership | null;
  /** Permission check against the active membership's API permission list. */
  can: (permission: string) => boolean;
  signIn: (input: SignInInput) => Promise<Result<IdentitySnapshot>>;
  signOut: () => Promise<Result<IdentitySnapshot>>;
  selectOrganization: (
    organizationId: string,
  ) => Promise<Result<IdentitySnapshot>>;
  refresh: () => Promise<Result<IdentitySnapshot>>;
  createCompany: (
    input: CreateCompanyInput,
  ) => Promise<Result<{ initialized: true }>>;
  acceptInvitation: (
    input: AcceptInvitationInput,
  ) => Promise<Result<{ accepted: true }>>;
  loadBootstrapStatus: () => Promise<Result<BootstrapStatus>>;
  /** Dismiss the current notice (after it has been shown). */
  dismissNotice: () => void;
}

const IdentityContext = createContext<IdentityContextValue | null>(null);

const BRIDGE_ERROR: Result<never> = {
  ok: false,
  error: {
    code: "DESKTOP_BRIDGE_ERROR",
    message:
      "The desktop connection service is unavailable. Restart the application.",
    status: null,
    kind: "configuration",
    isNetworkError: false,
  },
};

export function IdentityProvider({
  identity,
  children,
}: {
  identity: IdentityApi | null;
  children: ReactNode;
}) {
  const [snapshot, setSnapshot] = useState<IdentitySnapshot | null>(null);
  const [dismissedNoticeVersion, setDismissedNoticeVersion] = useState(-1);
  const latest = useRef<IdentitySnapshot | null>(null);

  // Only ever move forward: a late result from a superseded action cannot
  // overwrite a newer snapshot pushed by the main process.
  const accept = useCallback((next: IdentitySnapshot) => {
    if (latest.current && next.version < latest.current.version) return;
    latest.current = next;
    setSnapshot(next);
  }, []);

  useEffect(() => {
    if (!identity) return;
    let active = true;
    const unsubscribe = identity.subscribe((next) => {
      if (active) accept(next);
    });
    identity
      .getState()
      .then((next) => {
        if (active) accept(next);
      })
      .catch(() => undefined);
    return () => {
      active = false;
      unsubscribe();
    };
  }, [identity, accept]);

  const run = useCallback(
    async <T,>(work: () => Promise<Result<T>>): Promise<Result<T>> => {
      if (!identity) return BRIDGE_ERROR;
      try {
        return await work();
      } catch {
        return BRIDGE_ERROR;
      }
    },
    [identity],
  );

  const withSnapshot = useCallback(
    async (
      work: () => Promise<Result<IdentitySnapshot>>,
    ): Promise<Result<IdentitySnapshot>> => {
      const result = await run(work);
      if (result.ok) accept(result.data);
      return result;
    },
    [run, accept],
  );

  const value = useMemo<IdentityContextValue>(() => {
    const visible =
      snapshot && snapshot.notice && snapshot.version > dismissedNoticeVersion
        ? snapshot
        : snapshot
          ? { ...snapshot, notice: null }
          : null;
    const activeMembership =
      visible?.memberships.find(
        (membership) => membership.id === visible.activeOrganizationId,
      ) ?? null;
    return {
      snapshot: visible,
      bridgeMissing: identity === null,
      activeMembership,
      can: (permission) =>
        activeMembership?.permissions.includes(permission) ?? false,
      signIn: (input) => withSnapshot(() => identity!.signIn(input)),
      signOut: () => withSnapshot(() => identity!.signOut()),
      selectOrganization: (organizationId) =>
        withSnapshot(() => identity!.selectOrganization(organizationId)),
      refresh: () => withSnapshot(() => identity!.refresh()),
      createCompany: (input) => run(() => identity!.createCompany(input)),
      acceptInvitation: (input) => run(() => identity!.acceptInvitation(input)),
      loadBootstrapStatus: () => run(() => identity!.bootstrapStatus()),
      dismissNotice: () =>
        setDismissedNoticeVersion(latest.current?.version ?? -1),
    };
  }, [snapshot, dismissedNoticeVersion, identity, run, withSnapshot]);

  return (
    <IdentityContext.Provider value={value}>
      {children}
    </IdentityContext.Provider>
  );
}

export function useIdentity(): IdentityContextValue {
  const value = useContext(IdentityContext);
  if (!value)
    throw new Error("useIdentity must be used inside IdentityProvider.");
  return value;
}
