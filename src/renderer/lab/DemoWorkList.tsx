import { useState } from "react";
import { Button } from "../components/Button";
import { EmptyState } from "../components/EmptyState";
import { Icon } from "../components/Icon";
import { StatusBadge } from "../components/StatusBadge";
import { DataTable, type DataTableColumn } from "../ui/DataTable";
import { formatDateDisplay, DateInput } from "../ui/DateInput";
import { formatMoney } from "../ui/decimal";
import { FilterBar } from "../ui/FilterBar";
import { SearchInput } from "../ui/SearchInput";
import { SelectInput } from "../ui/SelectInput";
import { WorkList } from "../ui/WorkList";
import {
  DEMO_CURRENCY,
  DEMO_STATUS,
  statusOptions,
  type DemoRecord,
} from "./demo-data";

export interface DemoWorkListProps {
  records: readonly DemoRecord[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onOpen: (id: string) => void;
  onNew: () => void;
}

const columns: DataTableColumn<DemoRecord>[] = [
  {
    key: "reference",
    header: "Reference",
    value: (row) => row.reference,
    sortable: true,
    width: "9rem",
  },
  { key: "name", header: "Name", value: (row) => row.name, sortable: true },
  {
    key: "date",
    header: "Date",
    value: (row) => row.date,
    render: (row) => formatDateDisplay(row.date),
    sortable: true,
    width: "8rem",
  },
  {
    key: "status",
    header: "Status",
    value: (row) => DEMO_STATUS[row.status].label,
    render: (row) => (
      <StatusBadge tone={DEMO_STATUS[row.status].tone}>
        {DEMO_STATUS[row.status].label}
      </StatusBadge>
    ),
    sortable: true,
    width: "7rem",
  },
  {
    key: "amount",
    header: `Amount (${DEMO_CURRENCY})`,
    value: (row) => row.amount,
    render: (row) => formatMoney(row.amount),
    numeric: true,
    sortable: true,
    width: "9rem",
  },
];

/** Work list → record: the list is where work starts. */
export function DemoWorkList({
  records,
  selectedId,
  onSelect,
  onOpen,
  onNew,
}: DemoWorkListProps) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [fromDate, setFromDate] = useState("");

  const needle = query.trim().toLowerCase();
  const rows = records.filter(
    (record) =>
      (needle === "" ||
        record.reference.toLowerCase().includes(needle) ||
        record.name.toLowerCase().includes(needle)) &&
      (status === null || record.status === status) &&
      (fromDate === "" || record.date >= fromDate),
  );
  const activeFilters = (status ? 1 : 0) + (fromDate ? 1 : 0);

  return (
    <WorkList
      title="Demo records"
      actions={
        <Button variant="primary" size="sm" onClick={onNew}>
          <Icon name="plus" />
          New demo record
        </Button>
      }
      toolbar={
        <>
          <SearchInput
            label="Search demo records"
            value={query}
            onChange={setQuery}
            placeholder="Reference or name"
          />
          <FilterBar
            activeCount={activeFilters}
            onClear={() => {
              setStatus(null);
              setFromDate("");
            }}
          >
            <SelectInput
              label="Status"
              hideLabel
              value={status}
              onChange={setStatus}
              options={statusOptions}
              placeholder="Any status"
            />
            <DateInput
              label="From date"
              hideLabel
              value={fromDate}
              onChange={setFromDate}
            />
          </FilterBar>
        </>
      }
      summary={`${rows.length} of ${records.length} records`}
    >
      <DataTable
        label="Demo records"
        columns={columns}
        rows={rows}
        rowKey={(row) => row.id}
        selectedKey={selectedId}
        onSelect={onSelect}
        onActivate={onOpen}
        defaultSort={{ key: "reference", direction: "asc" }}
        emptyState={
          <EmptyState
            title="No demo records match"
            text="Adjust the search or filters."
            size="compact"
            action={
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setQuery("");
                  setStatus(null);
                  setFromDate("");
                }}
              >
                Clear search and filters
              </Button>
            }
          />
        }
      />
    </WorkList>
  );
}
