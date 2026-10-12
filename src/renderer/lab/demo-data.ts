// Local, fictional demo data for the development Component Lab. Nothing here
// is persisted, sent to the API, or shaped like a real business record.
import type { BadgeTone } from "../app/connection";
import type { EntityOption } from "../ui/EntityPicker";
import type { SelectOption } from "../ui/SelectInput";

/** ISO 4217 reserves XTS for testing; it is not a real currency. */
export const DEMO_CURRENCY = "XTS";

export type DemoStatus = "draft" | "open" | "closed";

export const DEMO_STATUS: Record<
  DemoStatus,
  { label: string; tone: BadgeTone }
> = {
  draft: { label: "Draft", tone: "neutral" },
  open: { label: "Open", tone: "info" },
  closed: { label: "Closed", tone: "success" },
};

export const statusOptions: SelectOption[] = [
  { value: "draft", label: "Draft" },
  { value: "open", label: "Open" },
  { value: "closed", label: "Closed" },
];

export const demoParties: EntityOption[] = [
  { id: "party-7f3a", label: "Example Party A", secondary: "Demo" },
  { id: "party-2c91", label: "Example Party B", secondary: "Demo" },
  { id: "party-b0d4", label: "Example Party C", secondary: "Demo" },
  {
    id: "party-e615",
    label: "Example Party D (inactive)",
    secondary: "Demo",
    disabled: true,
  },
];

export const demoAccounts: EntityOption[] = [
  { id: "acct-a7e4", label: "4000 — Demo Revenue", secondary: "Group A" },
  { id: "acct-91c0", label: "4010 — Demo Services", secondary: "Group A" },
  { id: "acct-3b2f", label: "4020 — Demo Other Income", secondary: "Group A" },
  { id: "acct-d58e", label: "5000 — Demo Costs", secondary: "Group B" },
  { id: "acct-66aa", label: "5010 — Demo Supplies", secondary: "Group B" },
  { id: "acct-1f09", label: "6000 — Demo Overheads", secondary: "Group B" },
  { id: "acct-c2d7", label: "1000 — Demo Bank", secondary: "Group C" },
  { id: "acct-08b1", label: "1100 — Demo Receivable", secondary: "Group C" },
];

export const demoLineOptions: SelectOption[] = [
  { value: "none", label: "None" },
  { value: "option-a", label: "Option A" },
  { value: "option-b", label: "Option B" },
];

/**
 * One line of a demo record. Lines are added and edited through the
 * structured line-item form, never by typing into a table cell.
 */
export interface DemoLine {
  /** Local key; ids stay internal and are never shown or typed. */
  key: string;
  description: string;
  accountId: string;
  accountLabel: string;
  quantity: string;
  rate: string;
  option: string;
  /** quantity × rate, worked out when the line is added. */
  amount: string;
}

export interface DemoRecord {
  id: string;
  reference: string;
  name: string;
  date: string;
  status: DemoStatus;
  partyId: string | null;
  notes: string;
  lines: DemoLine[];
  /** Sum of line amounts, maintained by the Lab. */
  amount: string;
}

export const accountLabel = (id: string): string =>
  demoAccounts.find((account) => account.id === id)?.label ?? "";

export const optionLabel = (value: string): string =>
  demoLineOptions.find((option) => option.value === value)?.label ?? "";

const line = (
  key: string,
  values: Omit<DemoLine, "key" | "accountLabel">,
): DemoLine => ({
  key,
  accountLabel: accountLabel(values.accountId),
  ...values,
});

export const initialDemoRecords: DemoRecord[] = [
  {
    id: "rec-001",
    reference: "DEMO-001",
    name: "Example A",
    date: "2026-09-01",
    status: "draft",
    partyId: "party-7f3a",
    notes: "",
    amount: "125.00",
    lines: [
      line("rec-001-l1", {
        description: "Demo service",
        accountId: "acct-a7e4",
        quantity: "2",
        rate: "50.00",
        option: "none",
        amount: "100.00",
      }),
      line("rec-001-l2", {
        description: "Demo support",
        accountId: "acct-91c0",
        quantity: "1",
        rate: "25.00",
        option: "none",
        amount: "25.00",
      }),
    ],
  },
  {
    id: "rec-002",
    reference: "DEMO-002",
    name: "Example B",
    date: "2026-09-03",
    status: "open",
    partyId: "party-2c91",
    notes: "Second fictional record.",
    amount: "250.00",
    lines: [
      line("rec-002-l1", {
        description: "Demo item",
        accountId: "acct-3b2f",
        quantity: "5",
        rate: "50.00",
        option: "option-a",
        amount: "250.00",
      }),
    ],
  },
  {
    id: "rec-003",
    reference: "DEMO-003",
    name: "Example C",
    date: "2026-09-05",
    status: "closed",
    partyId: "party-b0d4",
    notes: "",
    amount: "1000.01",
    lines: [
      line("rec-003-l1", {
        description: "Demo line one",
        accountId: "acct-d58e",
        quantity: "1",
        rate: "1000.01",
        option: "none",
        amount: "1000.01",
      }),
    ],
  },
  {
    id: "rec-004",
    reference: "DEMO-004",
    name: "Example D",
    date: "2026-09-08",
    status: "draft",
    partyId: "party-7f3a",
    notes: "",
    amount: "0.30",
    lines: [
      line("rec-004-l1", {
        description: "Demo fraction",
        accountId: "acct-66aa",
        quantity: "3",
        rate: "0.10",
        option: "none",
        amount: "0.30",
      }),
    ],
  },
  {
    id: "rec-005",
    reference: "DEMO-005",
    name: "Example E",
    date: "2026-09-10",
    status: "open",
    partyId: null,
    notes: "No party chosen yet.",
    amount: "1000000.99",
    lines: [
      line("rec-005-l1", {
        description: "Demo large value",
        accountId: "acct-1f09",
        quantity: "1",
        rate: "1000000.99",
        option: "option-b",
        amount: "1000000.99",
      }),
    ],
  },
  {
    id: "rec-006",
    reference: "DEMO-006",
    name: "Example F",
    date: "2026-09-12",
    status: "closed",
    partyId: "party-2c91",
    notes: "",
    amount: "60.00",
    lines: [
      line("rec-006-l1", {
        description: "Demo unit",
        accountId: "acct-a7e4",
        quantity: "4",
        rate: "15.00",
        option: "none",
        amount: "60.00",
      }),
    ],
  },
];
