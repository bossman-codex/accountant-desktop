import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { IdentityProvider } from "../src/renderer/app/identity";
import {
  PeriodRefusalNotice,
  isPeriodRefusal,
  type Refusal,
} from "../src/renderer/books/PeriodRefusal";
import { shortDate } from "../src/renderer/books/format";
import { authenticatedSnapshot, fakeIdentity, MEMBERSHIP_A } from "./helpers";

const MISSING: Refusal = {
  code: "ACCOUNTING_PERIOD_NOT_FOUND",
  message: "No open accounting period covers this date.",
  details: { accountingDate: "2026-09-28" },
};

const CLOSED: Refusal = {
  code: "ACCOUNTING_PERIOD_NOT_OPEN",
  message: "The accounting period covering this date is closed.",
  details: {
    accountingDate: "2026-09-15",
    periodName: "September 2026",
    periodStatus: "Closed",
    periodStart: "2026-09-01",
    periodEnd: "2026-09-30",
  },
};

/** Renders the notice behind the real identity provider, as the product does. */
async function show(refusal: Refusal, permissions: string[]) {
  const membership = { ...MEMBERSHIP_A, permissions };
  const identity = fakeIdentity(
    authenticatedSnapshot({
      memberships: [membership],
      activeOrganizationId: membership.id,
    }),
  );
  const view = render(
    <IdentityProvider identity={identity}>
      <PeriodRefusalNotice refusal={refusal} documentNoun="invoice" />
    </IdentityProvider>,
  );
  // The provider resolves its first snapshot asynchronously.
  await waitFor(() => expect(screen.getByRole("status")).toBeTruthy());
  return view;
}

const MANAGER: string[] = ["invoices.view", "invoices.post", "periods.manage"];
const CLERK: string[] = ["invoices.view", "invoices.post"];

describe("accounting period refusal guidance", () => {
  it("recognises period refusals and leaves other failures alone", () => {
    expect(isPeriodRefusal(MISSING)).toBe(true);
    expect(isPeriodRefusal(CLOSED)).toBe(true);
    expect(
      isPeriodRefusal({ code: "ACCOUNTING_SETTINGS_REQUIRED", message: "x" }),
    ).toBe(false);
    expect(isPeriodRefusal(null)).toBe(false);
  });

  it("explains a missing period, names the date, and offers the way to fix it", async () => {
    await show(MISSING, MANAGER);
    expect(screen.getByText(/cannot be issued yet/i)).toBeTruthy();
    expect(
      screen.getByText(/no open accounting period covering its invoice date/i),
    ).toBeTruthy();
    // The date is shown in business format, not ISO.
    // Business date formatting, not the ISO value the service sent.
    expect(screen.getByText(shortDate("2026-09-28"))).toBeTruthy();
    expect(document.body.textContent).not.toContain("2026-09-28");
    expect(
      screen.getByRole("button", { name: "Go to accounting periods" }),
    ).toBeTruthy();
    // There is no period to name, so none is claimed.
    expect(screen.queryByText("Period")).toBeNull();
  });

  it("distinguishes a closed period, and shows which one and what state it is in", async () => {
    await show(CLOSED, MANAGER);
    expect(
      screen.getByText(/falls inside a closed accounting period/i),
    ).toBeTruthy();
    expect(
      screen.getByText(
        `September 2026 (${shortDate("2026-09-01")} to ${shortDate("2026-09-30")})`,
      ),
    ).toBeTruthy();
    expect(screen.getByText("Closed")).toBeTruthy();
    // Different wording from the missing-period case: not the same generic error.
    expect(
      screen.queryByText(/no open accounting period covering/i),
    ).toBeNull();
  });

  it("never tells a user to open a period they have no permission to manage", async () => {
    await show(MISSING, CLERK);
    expect(
      screen.getByText(/ask someone who can manage accounting periods/i),
    ).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "Go to accounting periods" }),
    ).toBeNull();
    // The one thing they can do themselves is still offered.
    expect(screen.getByText(/change the invoice date/i)).toBeTruthy();
  });

  it("shows no raw enum or error code to the user", async () => {
    const { container } = await show(CLOSED, MANAGER);
    const text = container.textContent ?? "";
    expect(text).not.toContain("ACCOUNTING_PERIOD");
    expect(text).not.toMatch(/[a-z]_[a-z]/);
  });
});
