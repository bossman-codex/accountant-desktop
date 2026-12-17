import { describe, expect, it, vi } from "vitest";
import { ApiClient } from "../src/api/client";
import {
  IdentityManager,
  resolveActiveOrganization,
} from "../src/main/identity";
import type { PreferenceStore, SessionStore } from "../src/main/session-store";
import type { IdentitySnapshot } from "../src/shared/identity.types";

const TOKEN = "t".repeat(43);
const ORG_A = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Fictional A",
  currencyCode: "XTS",
  role: "owner",
  permissions: ["organization.view", "invoices.post"],
};
const ORG_B = {
  id: "22222222-2222-4222-8222-222222222222",
  name: "Fictional B",
  currencyCode: "XTS",
  role: "auditor",
  permissions: ["organization.view"],
};
const USER = {
  id: "99999999-9999-4999-8999-999999999999",
  email: "owner@example.test",
  firstName: "Fictional",
  lastName: null,
};
const SESSION = {
  user: USER,
  expiresAt: "2099-01-01T00:00:00.000Z",
  organizations: [ORG_A, ORG_B],
};

type Route = (init: RequestInit & { headers: Record<string, string> }) => {
  status: number;
  body: unknown;
};

function fakeStores(
  token: string | null = null,
  preferences: { activeOrganizationId?: string } = {},
) {
  let stored = token;
  let prefs = preferences;
  const store = {
    persistent: true,
    read: vi.fn(() => stored),
    write: vi.fn((value: string) => {
      stored = value;
    }),
    clear: vi.fn(() => {
      stored = null;
    }),
  };
  const preferenceStore = {
    read: vi.fn(() => prefs),
    write: vi.fn((value: { activeOrganizationId?: string }) => {
      prefs = value;
    }),
  };
  return {
    store: store as unknown as SessionStore,
    preferences: preferenceStore as unknown as PreferenceStore,
    stored: () => stored,
    prefs: () => prefs,
    spies: { store, preferenceStore },
  };
}

function setup(
  routes: Record<string, Route | "offline">,
  token: string | null = null,
  preferences = {},
) {
  const stores = fakeStores(token, preferences);
  const emitted: IdentitySnapshot[] = [];
  const manager = new IdentityManager({
    store: stores.store,
    preferences: stores.preferences,
    emit: (snapshot) => emitted.push(snapshot),
  });
  const calls: Array<{ path: string; headers: Record<string, string> }> = [];
  const transport: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    const key = `${init?.method ?? "GET"} ${url.pathname.replace("/api/v1", "")}`;
    const headers = Object.fromEntries(
      Object.entries((init?.headers as Record<string, string>) ?? {}),
    );
    calls.push({ path: key, headers });
    const route = routes[key];
    if (route === "offline") throw new TypeError("fetch failed");
    if (!route)
      return new Response(
        JSON.stringify({
          error: { code: "NOT_FOUND", message: "Route not found." },
        }),
        { status: 404 },
      );
    const result = route({ ...init, headers } as never);
    return new Response(JSON.stringify(result.body), {
      status: result.status,
      headers: { "content-type": "application/json" },
    });
  };
  const client = new ApiClient(
    {
      apiBaseUrl: "http://127.0.0.1:3000/api/v1",
      timeoutMs: 1000,
      environment: "test",
    },
    transport,
    manager.security(),
  );
  manager.attach(client);
  return { manager, client, emitted, calls, ...stores };
}

const ok =
  (data: unknown): Route =>
  () => ({ status: 200, body: { data } });
const fail =
  (status: number, code: string, message = "authored message"): Route =>
  () => ({ status, body: { error: { code, message } } });
const bootstrapInitialized = ok({
  available: false,
  state: "initialized",
  requiresSetupCode: false,
});

describe("IdentityManager startup", () => {
  it("is unauthenticated with bootstrap status when no session is stored", async () => {
    const t = setup({
      "GET /auth/bootstrap-status": ok({
        available: true,
        state: "unprovisioned",
        requiresSetupCode: false,
      }),
    });
    const snapshot = await t.manager.getState();
    expect(snapshot.status).toBe("unauthenticated");
    expect(snapshot.bootstrap).toEqual({
      available: true,
      state: "unprovisioned",
      requiresSetupCode: false,
    });
    expect(t.calls.map((c) => c.path)).toEqual(["GET /auth/bootstrap-status"]);
    expect(t.calls[0]?.headers.authorization).toBeUndefined();
  });

  it("validates a stored session and resolves the preferred organization", async () => {
    const t = setup({ "GET /auth/session": ok(SESSION) }, TOKEN, {
      activeOrganizationId: ORG_B.id,
    });
    const snapshot = await t.manager.getState();
    expect(snapshot.status).toBe("authenticated");
    expect(snapshot.user).toEqual(USER);
    expect(snapshot.memberships.map((m) => m.id)).toEqual([ORG_A.id, ORG_B.id]);
    expect(snapshot.activeOrganizationId).toBe(ORG_B.id);
    expect(t.calls[0]?.headers.authorization).toBe(`Bearer ${TOKEN}`);
    expect(JSON.stringify(snapshot)).not.toContain(TOKEN);
  });

  it("falls back deterministically when the saved organization is no longer a membership", async () => {
    const t = setup(
      { "GET /auth/session": ok({ ...SESSION, organizations: [ORG_A] }) },
      TOKEN,
      { activeOrganizationId: ORG_B.id },
    );
    const snapshot = await t.manager.getState();
    expect(snapshot.activeOrganizationId).toBe(ORG_A.id);
    expect(snapshot.notice).toBeNull();
    expect(t.prefs()).toEqual({ activeOrganizationId: ORG_A.id });
  });

  it("clears an expired stored session centrally with a human-readable notice", async () => {
    const t = setup(
      {
        "GET /auth/session": fail(
          401,
          "AUTH_SESSION_EXPIRED",
          "The session has expired.",
        ),
        "GET /auth/bootstrap-status": bootstrapInitialized,
      },
      TOKEN,
    );
    const snapshot = await t.manager.getState();
    expect(snapshot.status).toBe("unauthenticated");
    expect(snapshot.notice).toEqual({
      kind: "session-expired",
      message: "Your session has expired. Sign in again to continue.",
    });
    expect(t.stored()).toBeNull();
    await new Promise((r) => setTimeout(r, 10));
    expect(t.manager.state.bootstrap?.state).toBe("initialized");
  });

  it("keeps the stored session and reports unavailable when the API cannot be reached", async () => {
    const t = setup({}, TOKEN);
    const manager = new IdentityManager({
      store: t.store,
      preferences: t.preferences,
      emit: () => undefined,
    });
    manager.attach(
      new ApiClient(
        {
          apiBaseUrl: "http://127.0.0.1:3000/api/v1",
          timeoutMs: 1000,
          environment: "test",
        },
        async () => {
          throw new TypeError("fetch failed");
        },
        manager.security(),
      ),
    );
    const snapshot = await manager.getState();
    expect(snapshot.status).toBe("unavailable");
    expect(snapshot.unavailableReason).toMatch(/could not reach/);
    expect(snapshot.unavailableReason).not.toMatch(/ECONNREFUSED|fetch failed/);
    expect(t.stored()).toBe(TOKEN);
  });
});

describe("IdentityManager sign in and out", () => {
  it("stores the token from login and never exposes it in snapshots", async () => {
    const t = setup({
      "GET /auth/bootstrap-status": bootstrapInitialized,
      "POST /auth/login": ok({ ...SESSION, token: TOKEN }),
    });
    await t.manager.getState();
    const result = await t.manager.signIn({
      email: USER.email,
      password: "correct horse battery",
    });
    expect(result.ok && result.data.status).toBe("authenticated");
    expect(t.stored()).toBe(TOKEN);
    expect(JSON.stringify(t.emitted)).not.toContain(TOKEN);
    expect(t.calls.at(-1)?.headers.authorization).toBeUndefined();
  });

  it("surfaces invalid credentials without changing state", async () => {
    const t = setup({
      "GET /auth/bootstrap-status": bootstrapInitialized,
      "POST /auth/login": fail(
        401,
        "AUTH_INVALID_CREDENTIALS",
        "Invalid email or password.",
      ),
    });
    await t.manager.getState();
    const result = await t.manager.signIn({
      email: USER.email,
      password: "wrong",
    });
    expect(!result.ok && result.error.code).toBe("AUTH_INVALID_CREDENTIALS");
    expect(t.manager.state.status).toBe("unauthenticated");
    expect(t.manager.state.notice).toBeNull();
    expect(t.stored()).toBeNull();
  });

  it("logout revokes the server session and clears everything locally", async () => {
    const t = setup(
      {
        "GET /auth/session": ok(SESSION),
        "POST /auth/logout": ok({ loggedOut: true }),
        "GET /auth/bootstrap-status": bootstrapInitialized,
      },
      TOKEN,
    );
    await t.manager.getState();
    const result = await t.manager.signOut();
    expect(result.ok && result.data.status).toBe("unauthenticated");
    expect(
      t.calls.find((c) => c.path === "POST /auth/logout")?.headers
        .authorization,
    ).toBe(`Bearer ${TOKEN}`);
    expect(t.stored()).toBeNull();
    expect(t.manager.state.user).toBeNull();
    expect(t.manager.state.memberships).toEqual([]);
    expect(t.manager.state.activeOrganizationId).toBeNull();
    expect(t.manager.state.notice?.kind).toBe("signed-out");
  });

  it("logout while offline clears locally and says revocation was not confirmed", async () => {
    const t = setup(
      { "GET /auth/session": ok(SESSION), "POST /auth/logout": "offline" },
      TOKEN,
    );
    await t.manager.getState();
    const result = await t.manager.signOut();
    expect(result.ok && result.data.notice?.kind).toBe("signed-out-offline");
    expect(t.stored()).toBeNull();
  });
});

describe("IdentityManager organizations and central auth handling", () => {
  it("switches organizations from real memberships and reloads permissions", async () => {
    const t = setup({ "GET /auth/session": ok(SESSION) }, TOKEN);
    await t.manager.getState();
    const result = await t.manager.selectOrganization(ORG_B.id);
    expect(result.ok && result.data.activeOrganizationId).toBe(ORG_B.id);
    expect(t.prefs()).toEqual({ activeOrganizationId: ORG_B.id });
    expect(t.calls.filter((c) => c.path === "GET /auth/session")).toHaveLength(
      2,
    );
    // Subsequent requests carry the organization context centrally.
    expect(t.manager.security().headers()["x-organization-id"]).toBe(ORG_B.id);
  });

  it("rejects organizations the user is not a member of", async () => {
    const t = setup({ "GET /auth/session": ok(SESSION) }, TOKEN);
    await t.manager.getState();
    const result = await t.manager.selectOrganization(
      "33333333-3333-4333-8333-333333333333",
    );
    expect(!result.ok && result.error.code).toBe("ORGANIZATION_ACCESS_DENIED");
    expect(t.manager.state.activeOrganizationId).toBe(ORG_A.id);
  });

  it("a stale switch response never overwrites a newer switch", async () => {
    let release: (() => void) | null = null;
    const slow = new Promise<void>((resolve) => {
      release = resolve;
    });
    let sessionCalls = 0;
    const t = setup(
      {
        "GET /auth/session": () => ({ status: 200, body: { data: SESSION } }),
      },
      TOKEN,
    );
    // Replace the transport with one that delays the second session fetch.
    const original = t.client;
    const delayed = new ApiClient(
      {
        apiBaseUrl: "http://127.0.0.1:3000/api/v1",
        timeoutMs: 5000,
        environment: "test",
      },
      async (input, init) => {
        sessionCalls += 1;
        if (sessionCalls === 2) await slow;
        return new Response(JSON.stringify({ data: SESSION }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      },
      t.manager.security(),
    );
    t.manager.attach(delayed);
    void original;
    await t.manager.getState();
    const first = t.manager.selectOrganization(ORG_B.id); // delayed
    const second = await t.manager.selectOrganization(ORG_A.id); // fast
    expect(second.ok && second.data.activeOrganizationId).toBe(ORG_A.id);
    release!();
    await first;
    expect(t.manager.state.activeOrganizationId).toBe(ORG_A.id);
  });

  it("a 401 on any session-bound request clears the session once; 403 does not", async () => {
    const t = setup(
      {
        "GET /auth/session": ok(SESSION),
        "GET /auth/bootstrap-status": bootstrapInitialized,
        "GET /organizations": fail(
          403,
          "PERMISSION_DENIED",
          "Permission required: x",
        ),
      },
      TOKEN,
    );
    await t.manager.getState();
    await expect(
      t.client.request("/organizations", (v) => v),
    ).rejects.toMatchObject({ error: { code: "PERMISSION_DENIED" } });
    expect(t.manager.state.status).toBe("authenticated");
    expect(t.stored()).toBe(TOKEN);
    // Now the session is revoked server-side.
    const revoked = setup(
      {
        "GET /auth/session": ok(SESSION),
        "GET /organizations": fail(
          401,
          "AUTH_SESSION_REVOKED",
          "The session has been revoked.",
        ),
        "GET /auth/bootstrap-status": bootstrapInitialized,
      },
      TOKEN,
    );
    await revoked.manager.getState();
    await expect(
      revoked.client.request("/organizations", (v) => v),
    ).rejects.toMatchObject({ error: { code: "AUTH_SESSION_REVOKED" } });
    expect(revoked.manager.state.status).toBe("unauthenticated");
    expect(revoked.manager.state.notice?.kind).toBe("session-revoked");
    expect(revoked.stored()).toBeNull();
  });

  it("accepting an invitation for another user (401) does not invalidate the session", async () => {
    const t = setup(
      {
        "GET /auth/session": ok(SESSION),
        "POST /auth/invitations/accept": fail(
          401,
          "AUTH_REQUIRED",
          "Sign in as the invited user before accepting.",
        ),
      },
      TOKEN,
    );
    await t.manager.getState();
    const result = await t.manager.acceptInvitation({ token: "a".repeat(43) });
    expect(!result.ok && result.error.code).toBe("AUTH_REQUIRED");
    expect(t.manager.state.status).toBe("authenticated");
    expect(t.stored()).toBe(TOKEN);
  });

  it("createCompany reports initialization and refreshes bootstrap status", async () => {
    let initialized = false;
    const t = setup({
      "GET /auth/bootstrap-status": () => ({
        status: 200,
        body: {
          data: {
            available: !initialized,
            state: initialized ? "initialized" : "unprovisioned",
            requiresSetupCode: false,
          },
        },
      }),
      "POST /auth/bootstrap": () => {
        initialized = true;
        return { status: 201, body: { data: { initialized: true } } };
      },
    });
    await t.manager.getState();
    const result = await t.manager.createCompany({
      organizationName: "Fictional Co",
      countryCode: "NG",
      currencyCode: "NGN",
      firstName: "F",
      email: USER.email,
      password: "correct horse battery",
    });
    expect(result.ok).toBe(true);
    expect(t.manager.state.bootstrap?.state).toBe("initialized");
    expect(t.manager.state.notice?.kind).toBe("company-created");
    expect(t.manager.state.status).toBe("unauthenticated");
  });
});

describe("resolveActiveOrganization", () => {
  it("prefers candidates in order, then the first membership, then null", () => {
    expect(
      resolveActiveOrganization([ORG_B.id, ORG_A.id], [ORG_A, ORG_B]),
    ).toBe(ORG_B.id);
    expect(resolveActiveOrganization(["nope", ORG_A.id], [ORG_A, ORG_B])).toBe(
      ORG_A.id,
    );
    expect(resolveActiveOrganization([null, "nope"], [ORG_B, ORG_A])).toBe(
      ORG_B.id,
    );
    expect(resolveActiveOrganization([ORG_A.id], [])).toBeNull();
  });
});
