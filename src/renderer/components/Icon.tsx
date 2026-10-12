// One inline SVG icon set, 16px, 1.5px stroke. Icons are decorative and are
// always paired with visible text, so they are hidden from assistive tech.
export type IconName =
  | "home"
  | "sales"
  | "purchases"
  | "banking"
  | "accounting"
  | "reports"
  | "tax"
  | "payroll"
  | "settings"
  | "lab"
  | "search"
  | "close"
  | "chevron-down"
  | "chevron-up"
  | "plus"
  | "more"
  | "back"
  | "expenses"
  | "ledger"
  | "party"
  | "print"
  | "check"
  | "info"
  | "ai";

const PATHS: Record<IconName, string> = {
  home: "M2.5 7.5 8 3l5.5 4.5V13a.5.5 0 0 1-.5.5h-3v-4h-4v4H3a.5.5 0 0 1-.5-.5Z",
  sales: "M2.5 2.5h5l6 6-5 5-6-6ZM5.5 5.5h.01",
  purchases:
    "M3 4.5h10l-.8 7H3.8ZM6 4.5V3a2 2 0 0 1 4 0v1.5M4.5 13.5h.01M11.5 13.5h.01",
  banking:
    "M2 6.5 8 3l6 3.5H2ZM3.5 6.5V12M6.5 6.5V12M9.5 6.5V12M12.5 6.5V12M2 13.5h12",
  accounting:
    "M3 2.5h8a1 1 0 0 1 1 1v10H4a1 1 0 0 1-1-1ZM3 11h9M5.5 5.5h4M5.5 8h4",
  reports: "M2.5 13.5h11M4 11V7M7 11V4M10 11V8.5M13 11V5.5",
  tax: "M12.5 3.5l-9 9M5 3.5a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3ZM11 9.5a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3Z",
  payroll:
    "M6 8a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM2 13.5c0-2.2 1.8-3.5 4-3.5s4 1.3 4 3.5M10.5 3.5a2.5 2.5 0 0 1 0 4.5M12 10.2c1.2.4 2 1.4 2 3.3",
  settings:
    "M8 10.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M3.4 12.6l1.4-1.4M11.2 4.8l1.4-1.4",
  lab: "M6 2h4M6.5 2v4.5L3 12.5a1 1 0 0 0 .9 1.5h8.2a1 1 0 0 0 .9-1.5L9.5 6.5V2M4.5 10h7",
  search: "M7 11.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9ZM10.3 10.3 13.5 13.5",
  close: "M4 4l8 8M12 4l-8 8",
  "chevron-down": "M4 6.5 8 10.5l4-4",
  "chevron-up": "M4 9.5 8 5.5l4 4",
  plus: "M8 3.5v9M3.5 8h9",
  more: "M3.5 8h.01M8 8h.01M12.5 8h.01",
  back: "M9.5 3.5 5 8l4.5 4.5M5 8h8",
  expenses:
    "M3 2.5h10v11l-2-1.2-1.5 1.2L8 12.3l-1.5 1.2L5 12.3l-2 1.2ZM5.5 5.5h5M5.5 8h5",
  ledger: "M2.5 3.5h11v9h-11ZM2.5 6.5h11M6 6.5v6M9.5 6.5v6",
  party:
    "M8 7.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM3 13.5c0-2.5 2.2-4 5-4s5 1.5 5 4",
  print: "M4.5 6V2.5h7V6M4.5 11h-2V6h11v5h-2M4.5 9.5h7v4h-7Z",
  check: "M3.5 8.5 6.5 11.5l6-7",
  info: "M8 2.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11ZM8 7v4M8 5h.01",
  // A quiet four-point spark: the assistant, in the same stroke as the rest.
  ai: "M6.5 2.5 7.6 5.4 10.5 6.5 7.6 7.6 6.5 10.5 5.4 7.6 2.5 6.5 5.4 5.4ZM11.5 9.5l.6 1.4 1.4.6-1.4.6-.6 1.4-.6-1.4-1.4-.6 1.4-.6Z",
};

export function Icon({
  name,
  className,
}: {
  name: IconName;
  className?: string;
}) {
  return (
    <svg
      className={className}
      viewBox="0 0 16 16"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
