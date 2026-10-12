import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { AccountingPeriod } from "../../shared/master-data.types";
import { monthBounds, today } from "../books/format";
import { useDesktop, useQuery } from "../master-data/hooks";
import { useIdentity } from "./identity";

/**
 * The working period shown in the top bar. Registers, ledgers, reports and the
 * dashboard all default to it, so an accountant sets the period once. It starts
 * on the open accounting period that contains today, or the current calendar
 * month when no such period exists. In memory only; resets per company.
 */
export interface WorkingPeriod {
  fromDate: string;
  toDate: string;
  periods: AccountingPeriod[];
  setRange: (range: { fromDate: string; toDate: string }) => void;
}

const fallback = monthBounds(today());
const Context = createContext<WorkingPeriod>({
  ...fallback,
  periods: [],
  setRange: () => undefined,
});

export function WorkingPeriodProvider({ children }: { children: ReactNode }) {
  const desktop = useDesktop();
  const { can, snapshot } = useIdentity();
  const orgKey = snapshot?.activeOrganizationId ?? "none";
  const allowed = can("periods.view");
  const query = useQuery(
    desktop && allowed ? () => desktop.periods.list({ limit: 200 }) : null,
    `${orgKey}:working-periods:${allowed}`,
  );
  const [range, setRange] = useState<{
    fromDate: string;
    toDate: string;
  } | null>(null);
  const periods = useMemo(
    () =>
      [...(query.data?.items ?? [])].sort((a, b) =>
        b.startDate.localeCompare(a.startDate),
      ),
    [query.data],
  );

  // A working period belongs to one company: switching companies drops the
  // chosen range so the new company's own open period is picked up.
  useEffect(() => {
    setRange(null);
  }, [orgKey]);

  useEffect(() => {
    if (range || query.status !== "ready") return;
    const now = today();
    const current = periods.find(
      (p) => p.status === "open" && p.startDate <= now && p.endDate >= now,
    );
    if (current)
      setRange({ fromDate: current.startDate, toDate: current.endDate });
  }, [periods, query.status, range]);

  const value = useMemo<WorkingPeriod>(
    () => ({ ...(range ?? fallback), periods, setRange }),
    [range, periods],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export const useWorkingPeriod = () => useContext(Context);
