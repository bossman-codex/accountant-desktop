import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type {
  Company,
  OrganizationMember,
} from "../src/shared/master-data.types";
import { App } from "../src/renderer/app/App";
import {
  authenticatedSnapshot,
  fakeIdentity,
  installBridge,
  MEMBERSHIP_A,
} from "./helpers";

const ok = <T,>(data: T) => Promise.resolve({ ok: true as const, data });

const COMPANY: Company = {
  id: MEMBERSHIP_A.id,
  name: "Fictional Alpha Ltd",
  legalName: null,
  registrationNumber: null,
  taxIdentificationNumber: null,
  email: null,
  phone: null,
  address: null,
  countryCode: "NG",
  currencyCode: "NGN",
  logoMediaType: null,
  logoByteSize: null,
  logoUpdatedAt: null,
  invoiceBranchDisplay: "hidden",
};

const member = (
  over: Partial<OrganizationMember> = {},
): OrganizationMember => ({
  id: "22222222-2222-4222-8222-222222222222",
  userId: "33333333-3333-4333-8333-333333333333",
  email: "accountant@fictional.test",
  firstName: "Fictional",
  lastName: "Accountant",
  role: "accountant",
  status: "active",
  ...over,
});

function mount(
  hash: string,
  permissions: string[],
  overrides: Record<string, unknown> = {},
) {
  window.location.hash = hash;
  const membership = { ...MEMBERSHIP_A, permissions };
  const identity = fakeIdentity(
    authenticatedSnapshot({
      memberships: [membership],
      activeOrganizationId: membership.id,
    }),
  );
  const company = {
    get: vi.fn(() => ok(COMPANY)),
    save: vi.fn((i: unknown) => ok({ ...COMPANY, ...(i as object) })),
  };
  const access = {
    members: vi.fn(() =>
      ok([
        member(),
        member({
          id: "44444444-4444-4444-8444-444444444444",
          email: "owner@fictional.test",
          firstName: "Fictional",
          lastName: "Owner",
          role: "owner",
        }),
      ]),
    ),
    roles: vi.fn(() => ok([])),
    updateMember: vi.fn((i: { id: string; role: string }) =>
      ok(member({ id: i.id, role: i.role })),
    ),
    invite: vi.fn((i: { email: string; role: string }) =>
      ok({
        id: "x",
        email: i.email,
        role: i.role,
        expiresAt: "2026-12-01T00:00:00.000Z",
        acceptedAt: null,
        revokedAt: null,
      }),
    ),
    invitations: vi.fn(() => ok([])),
    revokeInvitation: vi.fn(() => ok({ id: "x" })),
    ...overrides,
  };
  installBridge({ company, access } as never, identity);
  const user = userEvent.setup();
  render(<App />);
  return { user, company, access };
}

const OWNER = [
  "organization.view",
  "organization.manage_members",
  "organization.manage_profile",
];
const VIEWER = ["organization.view"];

describe("Settings → Company", () => {
  it("loads the authoritative company and saves an edited address", async () => {
    const { user, company } = mount("#/company", OWNER);
    expect(
      await screen.findByRole("heading", { name: "Company" }),
    ).toBeTruthy();
    await waitFor(() =>
      expect(
        (screen.getByLabelText(/Company name/) as HTMLInputElement).value,
      ).toBe("Fictional Alpha Ltd"),
    );
    // Nothing can be saved until something changes.
    expect(
      (
        screen.getByRole("button", {
          name: "Save changes",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);

    await user.type(
      screen.getByLabelText(/Company address/),
      "12 Fictional Way\nLagos",
    );
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(company.save).toHaveBeenCalled());
    const sent = company.save.mock.calls[0]![0] as Record<string, unknown>;
    expect(sent.address).toBe("12 Fictional Way\nLagos");
    expect(sent.name).toBe("Fictional Alpha Ltd");
    // Empty optional fields are cleared, not stored as empty strings.
    expect(sent.legalName).toBeNull();
    // The renderer never supplies the organization.
    expect("organizationId" in sent).toBe(false);
    expect(await screen.findByText("Company details saved")).toBeTruthy();
  });

  it("refuses to save a company with no name", async () => {
    const { user, company } = mount("#/company", OWNER);
    await waitFor(() =>
      expect(screen.getByLabelText(/Company name/)).toBeTruthy(),
    );
    await user.clear(screen.getByLabelText(/Company name/));
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(await screen.findByText("Enter the company name.")).toBeTruthy();
    expect(company.save).not.toHaveBeenCalled();
  });

  it("shows the details read-only to someone who cannot change them", async () => {
    mount("#/company", VIEWER);
    expect(
      await screen.findByRole("heading", { name: "Company" }),
    ).toBeTruthy();
    expect(
      screen.getByText(/can see these details but not change them/i),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Save changes" })).toBeNull();
    await waitFor(() =>
      expect(
        (screen.getByLabelText(/Company name/) as HTMLInputElement).disabled,
      ).toBe(true),
    );
  });
});

describe("Settings → Users & Access", () => {
  it("lists who has access in business language, with no internal ids", async () => {
    mount("#/users-access", OWNER);
    expect(
      await screen.findByRole("heading", { name: /Users & access/i }),
    ).toBeTruthy();
    await waitFor(() =>
      expect(screen.getByText("Fictional Accountant")).toBeTruthy(),
    );
    // Each person's access is shown as a word on their own row.
    const rows = screen.getAllByRole("row").slice(1);
    expect(
      rows.some(
        (row) =>
          /Fictional Owner/.test(row.textContent ?? "") &&
          /Owner/.test(row.textContent ?? ""),
      ),
    ).toBe(true);
    expect(
      rows.some((row) => /Fictional Accountant/.test(row.textContent ?? "")),
    ).toBe(true);
    // Roles are shown as words, never as the API's own vocabulary.
    const main = screen.getByRole("main");
    expect(main.textContent).not.toMatch(/finance_manager|users-access/);
    expect(main.textContent).not.toMatch(
      /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}/i,
    );
  });

  it("changes someone's access through the service", async () => {
    const { user, access } = mount("#/users-access", OWNER);
    const changeButtons = await screen.findAllByRole("button", {
      name: "Change access",
    });
    await user.click(changeButtons[0]!);
    const dialog = await screen.findByRole("dialog");
    await user.selectOptions(
      within(dialog).getByLabelText(/Access/),
      "auditor",
    );
    await user.click(
      within(dialog).getByRole("button", { name: "Save access" }),
    );
    await waitFor(() =>
      expect(access.updateMember).toHaveBeenCalledWith({
        id: member().id,
        role: "auditor",
        status: "active",
      }),
    );
  });

  it("warns before touching the company's only owner", async () => {
    const { user } = mount("#/users-access", OWNER);
    const changeButtons = await screen.findAllByRole("button", {
      name: "Change access",
    });
    await user.click(changeButtons[1]!);
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/only owner/i)).toBeTruthy();
  });

  it("invites a user with a role, through the service", async () => {
    const { user, access } = mount("#/users-access", OWNER);
    await user.click(
      await screen.findByRole("button", { name: "Invite user" }),
    );
    const dialog = await screen.findByRole("dialog", { name: "Invite user" });
    await user.type(
      within(dialog).getByLabelText(/Email/),
      "new.person@fictional.test",
    );
    await user.selectOptions(
      within(dialog).getByLabelText(/Access/),
      "bookkeeper",
    );
    await user.click(
      within(dialog).getByRole("button", { name: "Send invitation" }),
    );
    await waitFor(() =>
      expect(access.invite).toHaveBeenCalledWith({
        email: "new.person@fictional.test",
        role: "bookkeeper",
      }),
    );
    expect(await screen.findByText("Invitation created")).toBeTruthy();
  });
});
