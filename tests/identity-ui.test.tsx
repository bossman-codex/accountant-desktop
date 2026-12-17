import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { App } from "../src/renderer/app/App";
import type { IdentitySnapshot } from "../src/shared/identity.types";
import type { Result } from "../src/shared/ipc.types";
import {
  MEMBERSHIP_A,
  MEMBERSHIP_B,
  authenticatedSnapshot,
  failure,
  fakeIdentity,
  installBridge,
  unauthenticatedSnapshot,
} from "./helpers";

const FRESH = unauthenticatedSnapshot({
  bootstrap: {
    available: true,
    state: "unprovisioned",
    requiresSetupCode: false,
  },
});

describe("startup and service states", () => {
  it("shows a startup state, never the shell, until identity is resolved", async () => {
    const identity = fakeIdentity(unauthenticatedSnapshot());
    let release: (v: IdentitySnapshot) => void = () => undefined;
    identity.getState.mockImplementation(
      () => new Promise<IdentitySnapshot>((resolve) => (release = resolve)),
    );
    installBridge({}, identity);
    render(<App />);
    expect(screen.getByText("Starting Accountant…")).toBeTruthy();
    expect(screen.queryByRole("navigation")).toBeNull();
    await act(async () => release(unauthenticatedSnapshot()));
    expect(
      await screen.findByRole("heading", { name: "Accountant" }),
    ).toBeTruthy();
  });

  it("distinguishes API unavailable from signed out and retries", async () => {
    const identity = fakeIdentity(
      unauthenticatedSnapshot({
        status: "unavailable",
        unavailableReason:
          "The desktop could not reach the accounting service at the configured address.",
        bootstrap: null,
      }),
    );
    installBridge({}, identity);
    render(<App />);
    expect(
      await screen.findByRole("heading", {
        name: "Accounting service unavailable",
      }),
    ).toBeTruthy();
    expect(screen.queryByLabelText(/Email/)).toBeNull();
    expect(screen.queryByRole("navigation")).toBeNull();
    identity.refresh.mockImplementation(() =>
      Promise.resolve({
        ok: true,
        data: authenticatedSnapshot({ version: 5 }),
      }),
    );
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "Retry" }));
    expect(
      await screen.findByRole("navigation", { name: "Primary" }),
    ).toBeTruthy();
  });
});

describe("unauthenticated identity surface", () => {
  it("offers Create company account only while the API says setup is available", async () => {
    installBridge({}, fakeIdentity(FRESH));
    const { unmount } = render(<App />);
    await screen.findByRole("heading", { name: "Accountant" });
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual([
      "Sign in",
      "Create company account",
      "Accept invitation",
    ]);
    expect(screen.queryByRole("navigation", { name: "Primary" })).toBeNull();
    expect(screen.queryByText("Sales")).toBeNull();
    unmount();
    installBridge({}, fakeIdentity(unauthenticatedSnapshot()));
    render(<App />);
    await screen.findByRole("heading", { name: "Accountant" });
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual([
      "Sign in",
      "Accept invitation",
    ]);
  });

  it("explains an unprovisioned private installation without exposing setup", async () => {
    installBridge(
      {},
      fakeIdentity(
        unauthenticatedSnapshot({
          bootstrap: {
            available: false,
            state: "unprovisioned",
            requiresSetupCode: true,
          },
        }),
      ),
    );
    render(<App />);
    await screen.findByRole("heading", { name: "Accountant" });
    expect(screen.getAllByRole("tab")).toHaveLength(2);
    expect(screen.getByText(/has not yet been provisioned/)).toBeTruthy();
  });

  it("shows the central session-expiry notice and no raw code", async () => {
    installBridge(
      {},
      fakeIdentity(
        unauthenticatedSnapshot({
          notice: {
            kind: "session-expired",
            message: "Your session has expired. Sign in again to continue.",
          },
        }),
      ),
    );
    const { container } = render(<App />);
    expect(
      await screen.findByText(
        "Your session has expired. Sign in again to continue.",
      ),
    ).toBeTruthy();
    expect(container.textContent).not.toMatch(/AUTH_SESSION_EXPIRED|401/);
  });
});

describe("sign in", () => {
  it("validates inline, focuses the first invalid field and submits with Enter", async () => {
    const identity = fakeIdentity(unauthenticatedSnapshot());
    installBridge({}, identity);
    render(<App />);
    const user = userEvent.setup();
    const email = await screen.findByLabelText(/Email/);
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(screen.getByText("Enter your email address.")).toBeTruthy();
    expect(email.getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(email);
    expect(identity.signIn).not.toHaveBeenCalled();
    await user.type(email, "owner@example.test");
    await user.type(
      screen.getByLabelText(/^Password/),
      "correct horse battery{Enter}",
    );
    expect(identity.signIn).toHaveBeenCalledWith({
      email: "owner@example.test",
      password: "correct horse battery",
    });
    expect(
      await screen.findByRole("navigation", { name: "Primary" }),
    ).toBeTruthy();
    expect(screen.getByText(MEMBERSHIP_A.name)).toBeTruthy();
  });

  it("shows the generic credential error, keeps the email and prevents duplicate submits", async () => {
    const identity = fakeIdentity(unauthenticatedSnapshot());
    let resolve: (v: Result<IdentitySnapshot>) => void = () => undefined;
    identity.signIn.mockImplementation(
      () => new Promise<Result<IdentitySnapshot>>((r) => (resolve = r)),
    );
    installBridge({}, identity);
    render(<App />);
    const user = userEvent.setup();
    await user.type(
      await screen.findByLabelText(/Email/),
      "owner@example.test",
    );
    await user.type(screen.getByLabelText(/^Password/), "wrong password");
    const button = screen.getByRole("button", { name: "Sign in" });
    await user.click(button);
    await user.click(screen.getByRole("button", { name: "Signing in…" }));
    expect(identity.signIn).toHaveBeenCalledTimes(1);
    await act(async () =>
      resolve(
        failure(
          "authentication",
          "Invalid email or password.",
          "AUTH_INVALID_CREDENTIALS",
          401,
        ),
      ),
    );
    expect(
      await screen.findByText("The email or password is incorrect."),
    ).toBeTruthy();
    expect((screen.getByLabelText(/Email/) as HTMLInputElement).value).toBe(
      "owner@example.test",
    );
    expect((screen.getByLabelText(/^Password/) as HTMLInputElement).value).toBe(
      "",
    );
    expect(document.activeElement).toBe(screen.getByLabelText(/^Password/));
  });

  it("has an accessible show/hide password toggle", async () => {
    installBridge({}, fakeIdentity(unauthenticatedSnapshot()));
    render(<App />);
    const password = (await screen.findByLabelText(
      /^Password/,
    )) as HTMLInputElement;
    expect(password.type).toBe("password");
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "Show password" }));
    expect(password.type).toBe("text");
    expect(
      screen
        .getByRole("button", { name: "Hide password" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
  });
});

describe("create company account", () => {
  it("collects only the API's fields, fills currency from country and returns to sign in", async () => {
    const identity = fakeIdentity(FRESH);
    installBridge({}, identity);
    render(<App />);
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole("tab", { name: "Create company account" }),
    );
    expect(screen.queryByLabelText(/setup code/i)).toBeNull();
    await user.click(
      screen.getByRole("button", { name: "Create company account" }),
    );
    expect(screen.getByText("Enter the company name.")).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByLabelText(/Company name/));
    await user.type(
      screen.getByLabelText(/Company name/),
      "Fictional Company Ltd",
    );
    await user.type(
      screen.getByRole("combobox", { name: /Country/ }),
      "Nigeria",
    );
    await user.keyboard("{Enter}");
    expect(
      (screen.getByLabelText(/Currency code/) as HTMLInputElement).value,
    ).toBe("NGN");
    await user.type(screen.getByLabelText(/First name/), "Fictional");
    await user.type(screen.getByLabelText(/Email/), "owner@example.test");
    await user.type(
      screen.getByLabelText(/^Password/),
      "correct horse battery",
    );
    await user.type(
      screen.getByLabelText(/Confirm password/),
      "correct horse batter",
    );
    await user.click(
      screen.getByRole("button", { name: "Create company account" }),
    );
    expect(screen.getByText("Passwords do not match.")).toBeTruthy();
    expect(identity.createCompany).not.toHaveBeenCalled();
    await user.type(screen.getByLabelText(/Confirm password/), "y");
    await user.click(
      screen.getByRole("button", { name: "Create company account" }),
    );
    expect(identity.createCompany).toHaveBeenCalledWith({
      organizationName: "Fictional Company Ltd",
      countryCode: "NG",
      currencyCode: "NGN",
      firstName: "Fictional",
      email: "owner@example.test",
      password: "correct horse battery",
    });
    expect(
      (await screen.findByRole("tab", { name: "Sign in" })).getAttribute(
        "aria-selected",
      ),
    ).toBe("true");
    expect((screen.getByLabelText(/Email/) as HTMLInputElement).value).toBe(
      "owner@example.test",
    );
  });

  it("asks for the one-time setup code only when the API requires it", async () => {
    installBridge(
      {},
      fakeIdentity(
        unauthenticatedSnapshot({
          bootstrap: {
            available: true,
            state: "provisioned",
            requiresSetupCode: true,
          },
        }),
      ),
    );
    render(<App />);
    await userEvent
      .setup()
      .click(
        await screen.findByRole("tab", { name: "Create company account" }),
      );
    expect(screen.getByLabelText(/One-time setup code/)).toBeTruthy();
  });
});

describe("accept invitation", () => {
  it("maps API outcomes to product wording", async () => {
    const identity = fakeIdentity(unauthenticatedSnapshot());
    identity.acceptInvitation.mockImplementation(() =>
      Promise.resolve(
        failure("http", "Invitation has expired.", "INVITATION_EXPIRED", 410),
      ),
    );
    installBridge({}, identity);
    render(<App />);
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole("tab", { name: "Accept invitation" }),
    );
    await user.click(screen.getByRole("button", { name: "Accept invitation" }));
    expect(
      screen.getByText("Enter the invitation code exactly as it was sent."),
    ).toBeTruthy();
    await user.type(screen.getByLabelText(/Invitation code/), "x".repeat(43));
    await user.type(screen.getByLabelText(/First name/), "Fictional");
    await user.type(
      screen.getByLabelText(/^Password/),
      "correct horse battery",
    );
    await user.type(
      screen.getByLabelText(/Confirm password/),
      "correct horse battery",
    );
    await user.click(screen.getByRole("button", { name: "Accept invitation" }));
    expect(
      await screen.findByText(
        "This invitation has expired. Ask for a new one.",
      ),
    ).toBeTruthy();
    expect(
      (screen.getByLabelText(/Invitation code/) as HTMLInputElement).value,
    ).toBe("");
    expect(document.body.textContent).not.toContain("INVITATION_EXPIRED");
  });
});

describe("authenticated shell identity", () => {
  it("shows one company plainly and a switcher for several, remounting the workspace on switch", async () => {
    const identity = fakeIdentity(
      authenticatedSnapshot({ memberships: [MEMBERSHIP_A, MEMBERSHIP_B] }),
    );
    installBridge({}, identity);
    render(<App />);
    const user = userEvent.setup();
    const switcher = await screen.findByRole("button", {
      name: /Switch company/,
    });
    expect(switcher.textContent).toContain(MEMBERSHIP_A.name);
    await user.click(switcher);
    const items = screen.getAllByRole("menuitemradio");
    expect(items.map((i) => i.textContent)).toEqual([
      MEMBERSHIP_A.name,
      MEMBERSHIP_B.name,
    ]);
    expect(items[0]?.getAttribute("aria-checked")).toBe("true");
    await user.click(items[1]!);
    expect(identity.selectOrganization).toHaveBeenCalledWith(MEMBERSHIP_B.id);
    expect(
      (await screen.findByRole("button", { name: /Switch company/ }))
        .textContent,
    ).toContain(MEMBERSHIP_B.name);
    expect(
      screen.getByRole("heading", { level: 1, name: "Financial overview" }),
    ).toBeTruthy();
  });

  it("shows a single company without a switcher and the user menu signs out", async () => {
    const identity = fakeIdentity();
    installBridge({}, identity);
    render(<App />);
    const user = userEvent.setup();
    expect(await screen.findByText(MEMBERSHIP_A.name)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Switch company/ })).toBeNull();
    await user.click(screen.getByRole("button", { name: /Account menu/ }));
    const menu = screen.getByRole("menu");
    expect(within(menu).getByText("owner@example.test")).toBeTruthy();
    expect(within(menu).getByText(`${MEMBERSHIP_A.name} · owner`)).toBeTruthy();
    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((i) => i.textContent),
    ).toEqual(["Company", "Users & Access", "Accept invitation…", "Sign out"]);
    await user.click(within(menu).getByRole("menuitem", { name: "Sign out" }));
    expect(identity.signOut).toHaveBeenCalled();
    expect(await screen.findByText("You have signed out.")).toBeTruthy();
    expect(screen.queryByRole("navigation", { name: "Primary" })).toBeNull();
  });

  it("the Accept invitation dialog can be closed with Cancel, the header button or Escape", async () => {
    const identity = fakeIdentity();
    installBridge({}, identity);
    render(<App />);
    const user = userEvent.setup();
    await screen.findByRole("navigation", { name: "Primary" });
    const openDialog = async () => {
      await user.click(screen.getByRole("button", { name: /Account menu/ }));
      await user.click(
        screen.getByRole("menuitem", { name: "Accept invitation…" }),
      );
      return screen.getByRole("dialog", { name: "Accept invitation" });
    };
    let dialog = await openDialog();
    expect(document.activeElement).toBe(
      within(dialog).getByLabelText(/Invitation code/),
    );
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement?.getAttribute("aria-label")).toMatch(
      /Account menu/,
    );
    dialog = await openDialog();
    await user.click(
      within(dialog).getByRole("button", { name: "Close dialog" }),
    );
    expect(screen.queryByRole("dialog")).toBeNull();
    dialog = await openDialog();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(identity.acceptInvitation).not.toHaveBeenCalled();
    // After a successful acceptance the dialog offers Close.
    dialog = await openDialog();
    await user.type(
      within(dialog).getByLabelText(/Invitation code/),
      "x".repeat(43),
    );
    await user.click(
      within(dialog).getByRole("button", { name: "Accept invitation" }),
    );
    expect(await within(dialog).findByText(/Invitation accepted/)).toBeTruthy();
    await user.click(within(dialog).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("returns to sign in when the main process pushes a session expiry", async () => {
    const identity = fakeIdentity();
    installBridge({}, identity);
    render(<App />);
    await screen.findByRole("navigation", { name: "Primary" });
    await act(async () =>
      identity.push(
        unauthenticatedSnapshot({
          version: 9,
          notice: {
            kind: "session-revoked",
            message: "Your session was ended. Sign in again to continue.",
          },
        }),
      ),
    );
    expect(
      await screen.findByText(
        "Your session was ended. Sign in again to continue.",
      ),
    ).toBeTruthy();
    expect(screen.queryByRole("navigation", { name: "Primary" })).toBeNull();
  });

  it("ignores stale snapshots with a lower version", async () => {
    const identity = fakeIdentity(authenticatedSnapshot({ version: 10 }));
    installBridge({}, identity);
    render(<App />);
    await screen.findByRole("navigation", { name: "Primary" });
    await act(async () =>
      identity.push(unauthenticatedSnapshot({ version: 3 })),
    );
    expect(screen.getByRole("navigation", { name: "Primary" })).toBeTruthy();
  });

  it("exposes permission checks from the active membership only", async () => {
    installBridge(
      {},
      fakeIdentity(
        authenticatedSnapshot({
          memberships: [MEMBERSHIP_A, MEMBERSHIP_B],
          activeOrganizationId: MEMBERSHIP_B.id,
        }),
      ),
    );
    render(<App />);
    expect(await screen.findByText(MEMBERSHIP_B.name)).toBeTruthy();
    const state = await window.accountant!.identity.getState();
    const active = state.memberships.find(
      (m) => m.id === state.activeOrganizationId,
    )!;
    expect(active.permissions).toContain("invoices.view");
    expect(active.permissions).not.toContain("organization.manage_members");
  });
});
