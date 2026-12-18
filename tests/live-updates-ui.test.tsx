import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { App } from "../src/renderer/app/App";
import type { Membership } from "../src/shared/identity.types";
import type { Result } from "../src/shared/ipc.types";
import type { Customer, CustomerUpdateInput } from "../src/shared/master-data.types";
import {
  MEMBERSHIP_A,
  authenticatedSnapshot,
  failure,
  fakeIdentity,
  fakeLiveUpdates,
  installBridge,
} from "./helpers";

const ID = "44444444-4444-4444-8444-444444444444";
const ok = <T,>(data: T): Result<T> => ({ ok: true, data });

const customer = (over: Partial<Customer> = {}): Customer => ({
  id: ID,
  customerCode: "C-001",
  name: "Fictional Customer",
  email: null,
  phone: null,
  billingAddress: null,
  taxIdentificationNumber: null,
  currencyCode: "XTS",
  isActive: true,
  version: 1,
  ...over,
});

let mounted = 0;
function mount(hash: string, customers: Record<string, unknown>) {
  mounted += 1;
  const membership: Membership = {
    ...MEMBERSHIP_A,
    id: `${String(mounted).padStart(8, "0")}-0000-4000-8000-0000000000aa`,
    permissions: [
      ...MEMBERSHIP_A.permissions,
      "customers.view",
      "customers.manage",
    ],
  };
  const live = fakeLiveUpdates();
  window.location.hash = hash;
  installBridge(
    { customers, liveUpdates: live } as never,
    fakeIdentity(
      authenticatedSnapshot({
        memberships: [membership],
        activeOrganizationId: membership.id,
      }),
    ),
  );
  render(<App />);
  return { live, user: userEvent.setup() };
}

const change = {
  type: "customer",
  id: ID,
  action: "updated",
} as const;

describe("live updates on screen", () => {
  it("refreshes an open list when someone else changes the company's data", async () => {
    let name = "Fictional Customer";
    const list = vi.fn(() =>
      Promise.resolve(
        ok({
          items: [customer({ name })],
          limit: 100,
          offset: 0,
          hasMore: false,
        }),
      ),
    );
    const { live } = mount("#/customers", {
      list,
      get: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    });
    await screen.findByText("Fictional Customer");
    const before = list.mock.calls.length;
    name = "Renamed Elsewhere Ltd";
    // A burst of notices refetches once.
    live.push(change);
    live.push(change);
    live.push(change);
    expect(await screen.findByText("Renamed Elsewhere Ltd")).toBeTruthy();
    expect(list.mock.calls.length).toBe(before + 1);
  });

  it("keeps what is being typed, refuses an outdated save, and reloads the other person's changes", async () => {
    let current = customer({ version: 2 });
    const update = vi.fn(
      ({ changes }: { id: string; changes: CustomerUpdateInput }) => {
        if (changes.version !== undefined && changes.version !== current.version)
          return Promise.resolve(
            failure(
              "http",
              "Someone else changed this record after you opened it. Reload it to see their changes.",
              "VERSION_CONFLICT",
              409,
            ),
          );
        current = {
          ...current,
          ...changes,
          version: (current.version ?? 0) + 1,
        };
        return Promise.resolve(ok(current));
      },
    );
    const { live, user } = mount(`#/customers/${ID}`, {
      list: vi.fn(),
      get: vi.fn(() => Promise.resolve(ok(current))),
      create: vi.fn(),
      update,
    });
    // The first record load can be slow while the whole suite runs at once.
    await screen.findByRole(
      "heading",
      { name: "Fictional Customer" },
      { timeout: 5000 },
    );
    await user.click(screen.getByRole("button", { name: "Edit" }));
    const dialog = await screen.findByRole("dialog", { name: "Edit customer" });
    await user.type(within(dialog).getByLabelText(/Phone/), "0100 000 000");

    // Someone else renames the customer while the dialog is open.
    current = { ...current, name: "Renamed Elsewhere Ltd", version: 3 };
    live.push(change);
    expect(
      await screen.findByRole("heading", { name: "Renamed Elsewhere Ltd" }),
    ).toBeTruthy();
    // The form did not follow: the typing and the original name are intact.
    expect(
      (within(dialog).getByLabelText(/Phone/) as HTMLInputElement).value,
    ).toBe("0100 000 000");
    expect(
      (within(dialog).getByLabelText(/^Name/) as HTMLInputElement).value,
    ).toBe("Fictional Customer");

    // The save carries the version the edit started from, and is refused.
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));
    expect(
      await within(dialog).findByText(
        "Someone else changed this customer after you opened it",
      ),
    ).toBeTruthy();
    expect(update).toHaveBeenLastCalledWith({
      id: ID,
      changes: expect.objectContaining({ phone: "0100 000 000", version: 2 }),
    });
    expect(current.phone).toBeNull();

    // Reload shows their changes; the edit is made again and saved.
    await user.click(within(dialog).getByRole("button", { name: "Reload" }));
    await waitFor(() =>
      expect(
        (within(dialog).getByLabelText(/^Name/) as HTMLInputElement).value,
      ).toBe("Renamed Elsewhere Ltd"),
    );
    expect(
      (within(dialog).getByLabelText(/Phone/) as HTMLInputElement).value,
    ).toBe("");
    await user.type(within(dialog).getByLabelText(/Phone/), "0100 000 000");
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(update).toHaveBeenLastCalledWith({
      id: ID,
      changes: expect.objectContaining({ phone: "0100 000 000", version: 3 }),
    });
    expect(current).toMatchObject({
      name: "Renamed Elsewhere Ltd",
      phone: "0100 000 000",
      version: 4,
    });
  });
});
