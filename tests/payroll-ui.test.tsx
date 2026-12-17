import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { App } from "../src/renderer/app/App";
import type { DesktopBridge } from "../src/shared/ipc.types";
import {
  MEMBERSHIP_A,
  authenticatedSnapshot,
  fakeIdentity,
  fakePayroll,
  installBridge,
} from "./helpers";

const id = (n: number) =>
  `${String(n).repeat(8)}-${String(n).repeat(4)}-4${String(n).repeat(3)}-8${String(n).repeat(3)}-${String(n).repeat(12)}`;
const PAYROLL_ROLE = {
  ...MEMBERSHIP_A,
  permissions: [
    "organization.view",
    "payroll.view",
    "payroll.manage",
    "accounts.view",
    "periods.view",
  ],
};

const employee = (n: number, number: string, first: string, last: string) => ({
  id: id(n),
  employeeNumber: number,
  firstName: first,
  lastName: last,
  email: null,
  phone: null,
  employmentStatus: "active" as const,
  hireDate: "2026-01-06",
  terminationDate: null,
  currencyCode: "NGN",
});

const component = (
  n: number,
  code: string,
  name: string,
  calculationType: "fixed_amount" | "percentage",
) => ({
  id: id(n),
  code,
  name,
  componentType: "earning" as const,
  calculationType,
  isStatutory: false,
  effectiveFrom: "2026-01-01",
  effectiveTo: null,
  expenseAccountId: null,
  liabilityAccountId: null,
});

function mount(
  hash: string,
  payroll = fakePayroll(),
  extra: Partial<DesktopBridge> = {},
) {
  installBridge(
    {
      payroll,
      accounts: {
        list: () =>
          Promise.resolve({
            ok: true,
            data: { items: [], limit: 500, offset: 0, hasMore: false },
          }),
        get: vi.fn(),
        create: vi.fn(),
      },
      ...extra,
    } as never,
    fakeIdentity(authenticatedSnapshot({ memberships: [PAYROLL_ROLE] })),
  );
  window.location.hash = hash;
  render(<App />);
  return userEvent.setup();
}

describe("payroll people and setup", () => {
  it("lists employees in a table and adds one through a structured form", async () => {
    const payroll = fakePayroll();
    vi.mocked(payroll.employees.list).mockResolvedValue({
      ok: true,
      data: {
        items: [employee(1, "EMP-001", "Existing", "Person")],
        hasMore: false,
      },
    } as never);
    vi.mocked(payroll.employees.create).mockResolvedValue({
      ok: true,
      data: employee(2, "EMP-010", "Ada", "Okafor"),
    } as never);
    const user = mount("#/payroll", payroll);

    const table = await screen.findByRole("grid", { name: "Employees" });
    expect(await within(table).findByText("Existing Person")).toBeTruthy();
    expect(within(table).queryAllByRole("textbox")).toHaveLength(0);

    await user.click(screen.getByRole("button", { name: "New employee" }));
    const dialog = await screen.findByRole("dialog", { name: "New employee" });
    await user.click(
      within(dialog).getByRole("button", { name: "Add employee" }),
    );
    expect(within(dialog).getByText("Enter the employee number.")).toBeTruthy();
    expect(payroll.employees.create).not.toHaveBeenCalled();

    await user.type(
      within(dialog).getByLabelText(/Employee number/),
      "EMP-010",
    );
    await user.type(within(dialog).getByLabelText(/First name/), "Ada");
    await user.type(within(dialog).getByLabelText(/Last name/), "Okafor");
    await user.type(within(dialog).getByLabelText(/^Email/), "not-an-email");
    await user.click(
      within(dialog).getByRole("button", { name: "Add employee" }),
    );
    expect(within(dialog).getByText(/valid email address/)).toBeTruthy();

    await user.clear(within(dialog).getByLabelText(/^Email/));
    await user.type(
      within(dialog).getByLabelText(/^Email/),
      "ada@example.test",
    );
    await user.click(
      within(dialog).getByRole("button", { name: "Add employee" }),
    );
    await waitFor(() =>
      expect(payroll.employees.create).toHaveBeenCalledTimes(1),
    );
    expect(vi.mocked(payroll.employees.create).mock.calls[0]![0]).toEqual({
      employeeNumber: "EMP-010",
      firstName: "Ada",
      lastName: "Okafor",
      email: "ada@example.test",
      phone: null,
      hireDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      terminationDate: null,
      employmentStatus: "active",
    });
  });

  it("opens an existing employee for editing without changing their number", async () => {
    const payroll = fakePayroll();
    vi.mocked(payroll.employees.list).mockResolvedValue({
      ok: true,
      data: {
        items: [employee(1, "EMP-001", "Existing", "Person")],
        hasMore: false,
      },
    } as never);
    vi.mocked(payroll.employees.update).mockResolvedValue({
      ok: true,
      data: employee(1, "EMP-001", "Existing", "Renamed"),
    } as never);
    const user = mount("#/payroll", payroll);
    const table = await screen.findByRole("grid", { name: "Employees" });
    await user.dblClick(await within(table).findByText("Existing Person"));
    const dialog = await screen.findByRole("dialog", { name: "Edit employee" });
    expect(
      (within(dialog).getByLabelText(/Employee number/) as HTMLInputElement)
        .disabled,
    ).toBe(true);
    await user.clear(within(dialog).getByLabelText(/Last name/));
    await user.type(within(dialog).getByLabelText(/Last name/), "Renamed");
    await user.click(
      within(dialog).getByRole("button", { name: "Save changes" }),
    );
    await waitFor(() =>
      expect(payroll.employees.update).toHaveBeenCalledWith({
        id: id(1),
        changes: expect.objectContaining({ lastName: "Renamed" }),
      }),
    );
  });

  it("asks for a percentage and its base only when the component is a percentage", async () => {
    const payroll = fakePayroll();
    vi.mocked(payroll.employees.list).mockResolvedValue({
      ok: true,
      data: {
        items: [employee(1, "EMP-001", "Existing", "Person")],
        hasMore: false,
      },
    } as never);
    vi.mocked(payroll.components.list).mockResolvedValue({
      ok: true,
      data: {
        items: [
          component(6, "BASIC", "Basic pay", "fixed_amount"),
          component(7, "HOUSING", "Housing", "percentage"),
        ],
        hasMore: false,
      },
    } as never);
    vi.mocked(payroll.assignments.list).mockResolvedValue({
      ok: true,
      data: { items: [], hasMore: false },
    } as never);
    vi.mocked(payroll.assignments.create).mockResolvedValue({
      ok: true,
      data: { id: id(8) },
    } as never);
    const user = mount("#/payroll", payroll);
    await user.click(await screen.findByRole("radio", { name: "Pay setup" }));
    await user.click(
      await screen.findByRole("button", { name: "New pay setup line" }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: "New pay setup line",
    });

    await user.type(within(dialog).getByLabelText(/^Employee/), "Existing");
    await user.click(
      await screen.findByRole("option", { name: /Existing Person/ }),
    );
    await user.type(within(dialog).getByLabelText(/^Pay component/), "BASIC");
    await user.click(await screen.findByRole("option", { name: /BASIC/ }));
    expect(within(dialog).getByLabelText(/^Amount/)).toBeTruthy();
    expect(within(dialog).queryByLabelText(/^Percentage\*?$/)).toBeNull();

    await user.clear(within(dialog).getByLabelText(/^Pay component/));
    await user.type(within(dialog).getByLabelText(/^Pay component/), "HOUSING");
    await user.click(await screen.findByRole("option", { name: /HOUSING/ }));
    expect(within(dialog).getByLabelText(/^Percentage\*?$/)).toBeTruthy();
    await user.click(within(dialog).getByRole("button", { name: "Add line" }));
    expect(within(dialog).getByText("Enter the percentage.")).toBeTruthy();
    expect(
      within(dialog).getByText("Choose the component this is a percentage of."),
    ).toBeTruthy();

    await user.type(within(dialog).getByLabelText(/^Percentage\*?$/), "10");
    await user.type(within(dialog).getByLabelText(/Percentage of/), "BASIC");
    await user.click(await screen.findByRole("option", { name: /BASIC/ }));
    await user.click(within(dialog).getByRole("button", { name: "Add line" }));
    await waitFor(() =>
      expect(payroll.assignments.create).toHaveBeenCalledWith({
        employeeId: id(1),
        componentId: id(7),
        amount: "0",
        percentage: "10",
        baseComponentId: id(6),
        roundingMode: null,
        effectiveFrom: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
        effectiveTo: null,
      }),
    );
  });
});

describe("payroll runs", () => {
  it("shows a calculated run read-only and posts it after approval", async () => {
    const payroll = fakePayroll();
    const result = {
      employeeId: id(1),
      grossEarnings: "250000.0000",
      employeeDeductions: "20000.0000",
      employeeContributions: "20000.0000",
      employerContributions: "25000.0000",
      statutoryDeductions: "30000.0000",
      netPay: "200000.0000",
      requiresReview: false,
      reviewReasons: [],
      lines: [
        {
          code: "BASIC",
          name: "Basic pay",
          type: "earning",
          amount: "250000.0000",
        },
      ],
      context: {
        employee: {
          employeeNumber: "EMP-001",
          firstName: "Existing",
          lastName: "Person",
        },
      },
    };
    vi.mocked(payroll.runs.get).mockResolvedValue({
      ok: true,
      data: {
        id: id(3),
        name: "June payroll",
        periodStart: "2026-06-01",
        periodEnd: "2026-06-30",
        paymentDate: "2026-06-28",
        currencyCode: "NGN",
        frequency: "monthly",
        status: "approved",
        journalId: null,
        reversalJournalId: null,
        result: {
          employees: [result],
          grossEarnings: "250000.0000",
          employeeDeductions: "20000.0000",
          employeeContributions: "20000.0000",
          employerContributions: "25000.0000",
          netPay: "200000.0000",
          requiresReview: false,
          reviewReasons: [],
        },
      },
    } as never);
    vi.mocked(payroll.runs.post).mockResolvedValue({
      ok: true,
      data: { journalId: id(9) },
    } as never);
    const user = mount(`#/payroll/${id(3)}`, payroll);

    const statement = await screen.findByRole("table", {
      name: "Payroll run results",
    });
    expect(within(statement).getByText("EMP-001")).toBeTruthy();
    // The figure and its column total both show.
    expect(within(statement).getAllByText("250,000.00")).toHaveLength(2);
    expect(within(statement).getAllByText("200,000.00")).toHaveLength(2);
    // Nothing on a run is typed: the engine owns every figure.
    expect(within(statement).queryAllByRole("textbox")).toHaveLength(0);
    await user.click(screen.getByRole("button", { name: "Post to ledger…" }));
    await user.click(screen.getByRole("button", { name: "Post" }));
    await waitFor(() =>
      expect(payroll.runs.post).toHaveBeenCalledWith({
        id: id(3),
        postingDate: expect.any(String),
      }),
    );
  });

  it("does not offer payroll to a membership without the permission", async () => {
    installBridge(
      { payroll: fakePayroll() } as never,
      fakeIdentity(
        authenticatedSnapshot({
          memberships: [
            { ...MEMBERSHIP_A, permissions: ["organization.view"] },
          ],
        }),
      ),
    );
    window.location.hash = "#/payroll";
    render(<App />);
    expect(await screen.findByText("Not available for your role")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Payroll" })).toBeNull();
  });
});
