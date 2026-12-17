import { vi } from "vitest";
import type {
  ApiError,
  DesktopBridge,
  HealthResponse,
  LiveChange,
  Result,
  StartupInfo,
} from "../src/shared/ipc.types";
import type {
  IdentityApi,
  IdentitySnapshot,
  Membership,
} from "../src/shared/identity.types";

export const STARTUP: StartupInfo = {
  version: "0.1.0",
  environment: "development",
  config: { ok: true, data: { apiBaseUrl: "http://127.0.0.1:3000/api/v1" } },
};

export const HEALTHY: Result<HealthResponse> = {
  ok: true,
  data: { status: "ok" },
};

export function failure(
  kind: ApiError["kind"],
  message = "raw transport text",
  code = "TEST_ERROR",
  status: number | null = null,
): Result<never> {
  return {
    ok: false,
    error: {
      code,
      message,
      status,
      kind,
      isNetworkError: kind === "network" || kind === "timeout",
    },
  };
}

/** Clearly fictional memberships for renderer tests. */
export const MEMBERSHIP_A: Membership = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Fictional Company Ltd",
  currencyCode: "XTS",
  role: "owner",
  permissions: [
    "organization.view",
    "organization.manage_members",
    "invoices.view",
  ],
};

export const MEMBERSHIP_B: Membership = {
  id: "22222222-2222-4222-8222-222222222222",
  name: "Second Fictional Co",
  currencyCode: "XTS",
  role: "auditor",
  permissions: ["organization.view", "invoices.view"],
};

export const USER = {
  id: "99999999-9999-4999-8999-999999999999",
  email: "owner@example.test",
  firstName: "Fictional",
  lastName: "Owner",
};

export function authenticatedSnapshot(
  overrides: Partial<IdentitySnapshot> = {},
): IdentitySnapshot {
  return {
    version: 1,
    status: "authenticated",
    user: USER,
    memberships: [MEMBERSHIP_A],
    activeOrganizationId: MEMBERSHIP_A.id,
    expiresAt: "2099-01-01T00:00:00.000Z",
    notice: null,
    bootstrap: null,
    unavailableReason: null,
    ...overrides,
  };
}

export function unauthenticatedSnapshot(
  overrides: Partial<IdentitySnapshot> = {},
): IdentitySnapshot {
  return {
    version: 1,
    status: "unauthenticated",
    user: null,
    memberships: [],
    activeOrganizationId: null,
    expiresAt: null,
    notice: null,
    bootstrap: {
      available: false,
      state: "initialized",
      requiresSetupCode: false,
    },
    unavailableReason: null,
    ...overrides,
  };
}

export interface FakeIdentity extends IdentityApi {
  /** Simulate a main-process push (e.g. central session expiry). */
  push: (snapshot: IdentitySnapshot) => void;
  getState: ReturnType<typeof vi.fn<IdentityApi["getState"]>>;
  signIn: ReturnType<typeof vi.fn<IdentityApi["signIn"]>>;
  signOut: ReturnType<typeof vi.fn<IdentityApi["signOut"]>>;
  selectOrganization: ReturnType<
    typeof vi.fn<IdentityApi["selectOrganization"]>
  >;
  refresh: ReturnType<typeof vi.fn<IdentityApi["refresh"]>>;
  createCompany: ReturnType<typeof vi.fn<IdentityApi["createCompany"]>>;
  acceptInvitation: ReturnType<typeof vi.fn<IdentityApi["acceptInvitation"]>>;
  bootstrapStatus: ReturnType<typeof vi.fn<IdentityApi["bootstrapStatus"]>>;
}

export function fakeIdentity(
  initial: IdentitySnapshot = authenticatedSnapshot(),
): FakeIdentity {
  const listeners = new Set<(snapshot: IdentitySnapshot) => void>();
  let current = initial;
  const next = (changes: Partial<IdentitySnapshot>): IdentitySnapshot => {
    current = { ...current, ...changes, version: current.version + 1 };
    return current;
  };
  const fake: FakeIdentity = {
    push: (snapshot) => {
      current = snapshot;
      for (const listener of listeners) listener(snapshot);
    },
    getState: vi.fn(() => Promise.resolve(current)),
    bootstrapStatus: vi.fn(() =>
      Promise.resolve({
        ok: true as const,
        data: current.bootstrap ?? {
          available: false,
          state: "initialized" as const,
          requiresSetupCode: false,
        },
      }),
    ),
    signIn: vi.fn(() =>
      Promise.resolve({
        ok: true as const,
        data: next(authenticatedSnapshot({ version: current.version })),
      }),
    ),
    signOut: vi.fn(() =>
      Promise.resolve({
        ok: true as const,
        data: next({
          ...unauthenticatedSnapshot(),
          notice: { kind: "signed-out", message: "You have signed out." },
        }),
      }),
    ),
    selectOrganization: vi.fn((organizationId: string) =>
      Promise.resolve({
        ok: true as const,
        data: next({ activeOrganizationId: organizationId, notice: null }),
      }),
    ),
    refresh: vi.fn(() => Promise.resolve({ ok: true as const, data: current })),
    createCompany: vi.fn(() =>
      Promise.resolve({
        ok: true as const,
        data: { initialized: true as const },
      }),
    ),
    acceptInvitation: vi.fn(() =>
      Promise.resolve({ ok: true as const, data: { accepted: true as const } }),
    ),
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  return fake;
}

const emptyPage = () =>
  Promise.resolve({ ok: true as const, data: { items: [], hasMore: false } });
const emptyBatch = () =>
  Promise.resolve({
    ok: true as const,
    data: { results: [], succeeded: 0, failed: 0 },
  });

/** Books, ledger and report namespaces answering with empty, well-formed data. */
export function fakeLedger(): DesktopBridge["ledger"] {
  return {
    journals: {
      list: vi.fn(emptyPage),
      get: vi.fn(() =>
        Promise.resolve(failure("http", "x", "SOURCE_NOT_FOUND", 404)),
      ),
      createBatch: vi.fn(emptyBatch),
      postBatch: vi.fn(emptyBatch),
      voidDraft: vi.fn(() =>
        Promise.resolve(failure("http", "x", "SOURCE_NOT_FOUND", 404)),
      ),
      reverse: vi.fn(() =>
        Promise.resolve(failure("http", "x", "SOURCE_NOT_FOUND", 404)),
      ),
    },
    documents: {
      list: vi.fn(emptyPage),
      get: vi.fn(() =>
        Promise.resolve(failure("http", "x", "SOURCE_NOT_FOUND", 404)),
      ),
      createBatch: vi.fn(emptyBatch),
      postBatch: vi.fn(emptyBatch),
      voidDraft: vi.fn(() =>
        Promise.resolve(failure("http", "x", "SOURCE_NOT_FOUND", 404)),
      ),
      open: vi.fn(() => Promise.resolve({ ok: true as const, data: [] })),
      taxOptions: vi.fn(() => Promise.resolve({ ok: true as const, data: [] })),
    },
    payments: {
      list: vi.fn(emptyPage),
      record: vi.fn(() => Promise.resolve(failure("validation"))),
    },
    expenses: {
      list: vi.fn(emptyPage),
      record: vi.fn(() => Promise.resolve(failure("validation"))),
    },
    report: vi.fn(() =>
      Promise.resolve(failure("http", "x", "REPORT_ACCESS_DENIED", 403)),
    ),
  } as unknown as DesktopBridge["ledger"];
}

export function fakePayroll(): DesktopBridge["payroll"] {
  return {
    employees: {
      list: vi.fn(emptyPage),
      create: vi.fn(() => Promise.resolve(failure("validation"))),
      update: vi.fn(() => Promise.resolve(failure("validation"))),
    },
    components: {
      list: vi.fn(emptyPage),
      create: vi.fn(() => Promise.resolve(failure("validation"))),
    },
    assignments: {
      list: vi.fn(emptyPage),
      create: vi.fn(() => Promise.resolve(failure("validation"))),
      end: vi.fn(() => Promise.resolve(failure("validation"))),
    },
    runs: {
      list: vi.fn(emptyPage),
      get: vi.fn(() =>
        Promise.resolve(failure("http", "x", "PAYROLL_RUN_NOT_FOUND", 404)),
      ),
      create: vi.fn(() => Promise.resolve(failure("validation"))),
      calculate: vi.fn(() => Promise.resolve(failure("validation"))),
      approve: vi.fn(() => Promise.resolve(failure("validation"))),
      post: vi.fn(() => Promise.resolve(failure("validation"))),
      payslip: vi.fn(() => Promise.resolve(failure("validation"))),
    },
  } as unknown as DesktopBridge["payroll"];
}

const emptyMasterPage = () =>
  Promise.resolve({
    ok: true as const,
    data: { items: [], limit: 100, offset: 0, hasMore: false },
  });

/** Installs a fake preload bridge on window and returns its spies. */
/**
 * A stand-in for the main process's live-update stream: `push` delivers a
 * change notice to every subscriber, as main would.
 */
export function fakeLiveUpdates() {
  const listeners = new Set<(change: LiveChange) => void>();
  return {
    subscribe: vi.fn((listener: (change: LiveChange) => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    }),
    push: (change: LiveChange) => {
      for (const listener of [...listeners]) listener(change);
    },
    get listeners() {
      return listeners.size;
    },
  };
}

export function installBridge(
  overrides: Partial<Omit<DesktopBridge, "identity">> = {},
  identity: FakeIdentity = fakeIdentity(),
): {
  getStartupInfo: ReturnType<typeof vi.fn>;
  checkHealth: ReturnType<typeof vi.fn>;
  identity: FakeIdentity;
} {
  const bridge = {
    getStartupInfo: vi.fn(() => Promise.resolve(STARTUP)),
    checkHealth: vi.fn(() => Promise.resolve(HEALTHY)),
    periods: { list: vi.fn(emptyMasterPage), get: vi.fn(), create: vi.fn() },
    customers: {
      list: vi.fn(emptyMasterPage),
      get: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    suppliers: {
      list: vi.fn(emptyMasterPage),
      get: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    productServices: {
      list: vi.fn(emptyMasterPage),
      get: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      import: vi.fn(),
      chooseImportFile: vi.fn(() =>
        Promise.resolve({ ok: true as const, data: null }),
      ),
      saveImportTemplate: vi.fn(() =>
        Promise.resolve({
          ok: true as const,
          data: {
            saved: false,
            fileName: "products-services-import-template.csv",
          },
        }),
      ),
    },
    accounts: {
      list: vi.fn(emptyMasterPage),
      get: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    bankAccounts: {
      list: vi.fn(emptyMasterPage),
      get: vi.fn(),
      create: vi.fn(),
    },
    ledger: fakeLedger(),
    payroll: fakePayroll(),
    liveUpdates: fakeLiveUpdates(),
    ...overrides,
    identity,
  };
  window.accountant = bridge as unknown as DesktopBridge;
  return bridge as never;
}
