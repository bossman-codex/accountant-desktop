import { useState } from "react";
import { Button } from "../components/Button";
import { EmptyState } from "../components/EmptyState";
import { StatusBadge } from "../components/StatusBadge";
import { ConfirmationDialog } from "../ui/ConfirmationDialog";
import { formatDateDisplay } from "../ui/DateInput";
import { formatMoney } from "../ui/decimal";
import { RecordHeader } from "../ui/RecordHeader";
import { RecordToolbar } from "../ui/RecordToolbar";
import { TabPanel, Tabs } from "../ui/Tabs";
import { DetailList } from "../master-data/components";
import {
  DEMO_CURRENCY,
  DEMO_STATUS,
  demoParties,
  optionLabel,
  type DemoRecord,
} from "./demo-data";

export interface DemoRecordWorkspaceProps {
  record: DemoRecord;
  onEdit: () => void;
  onDuplicate: (record: DemoRecord) => void;
  onRemove: (id: string) => void;
  onBack: () => void;
}

const TABS = [
  { id: "general", label: "General" },
  { id: "related", label: "Related", count: 0 },
  { id: "activity", label: "Activity", count: 2 },
];

/**
 * Record detail: a saved record is read, not edited. The fields are shown as
 * values with an explicit Edit action that opens the structured form — the
 * approved pattern for every record workspace (docs/ui-architecture.md).
 */
export function DemoRecordWorkspace({
  record,
  onEdit,
  onDuplicate,
  onRemove,
  onBack,
}: DemoRecordWorkspaceProps) {
  const [tab, setTab] = useState("general");
  const [confirmRemove, setConfirmRemove] = useState(false);
  const party = demoParties.find((option) => option.id === record.partyId);
  const status = DEMO_STATUS[record.status];

  return (
    <div className="page lab-record">
      <RecordHeader
        title={record.reference}
        subtitle={record.name || "Unnamed demo record"}
        status={<StatusBadge tone={status.tone}>{status.label}</StatusBadge>}
        back={{ label: "Demo records", onSelect: onBack }}
        meta={`Fictional record · ${DEMO_CURRENCY} ${formatMoney(record.amount)}`}
        actions={
          <RecordToolbar
            primary={{ id: "edit", label: "Edit", onSelect: onEdit }}
            secondary={[
              {
                id: "duplicate",
                label: "Duplicate",
                onSelect: () => onDuplicate(record),
              },
            ]}
            destructive={{
              id: "remove",
              label: "Remove",
              onSelect: () => setConfirmRemove(true),
            }}
          />
        }
      />
      <div className="record-body">
        <Tabs
          tabs={TABS}
          value={tab}
          onChange={setTab}
          label="Record sections"
          idPrefix="demo-record"
        />
        <TabPanel
          id="general"
          active={tab === "general"}
          idPrefix="demo-record"
        >
          <section className="record-section" aria-label="Record details">
            <h2 className="section-heading">Record details</h2>
            <DetailList
              items={[
                { label: "Reference", value: record.reference },
                { label: "Name", value: record.name },
                { label: "Date", value: formatDateDisplay(record.date) },
                { label: "Party", value: party?.label ?? null },
                {
                  label: "Status",
                  value: (
                    <StatusBadge tone={status.tone}>{status.label}</StatusBadge>
                  ),
                },
                { label: "Notes", value: record.notes },
              ]}
            />
          </section>
          <section className="record-section" aria-label="Line items">
            <h2 className="section-heading">Line items</h2>
            {record.lines.length ? (
              <div className="line-items">
                <table
                  className="line-items__table"
                  aria-label="Demo record lines"
                >
                  <thead>
                    <tr>
                      <th className="line-items__index" scope="col">
                        #
                      </th>
                      <th scope="col">Description</th>
                      <th scope="col">Account</th>
                      <th scope="col" className="num">
                        Qty
                      </th>
                      <th scope="col" className="num">
                        Rate
                      </th>
                      <th scope="col">Option</th>
                      <th scope="col" className="num">
                        Amount ({DEMO_CURRENCY})
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {record.lines.map((line, index) => (
                      <tr key={line.key}>
                        <td className="line-items__index">{index + 1}</td>
                        <td>{line.description}</td>
                        <td>{line.accountLabel}</td>
                        <td className="num">{line.quantity}</td>
                        <td className="num">{formatMoney(line.rate)}</td>
                        <td>{optionLabel(line.option)}</td>
                        <td className="num">{formatMoney(line.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td />
                      <td colSpan={5}>Total</td>
                      <td className="num">{formatMoney(record.amount)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            ) : (
              <EmptyState
                title="No lines"
                text="This demo record has no line items."
                size="compact"
                action={
                  <Button variant="secondary" size="sm" onClick={onEdit}>
                    Edit record
                  </Button>
                }
              />
            )}
          </section>
        </TabPanel>
        <TabPanel
          id="related"
          active={tab === "related"}
          idPrefix="demo-record"
        >
          <EmptyState
            title="Nothing related yet"
            text="Related records from other modules would be listed here as tables."
            size="compact"
          />
        </TabPanel>
        <TabPanel
          id="activity"
          active={tab === "activity"}
          idPrefix="demo-record"
        >
          <ul className="lab-activity">
            <li>Created in the Component Lab (fictional).</li>
            <li>Last edited in this session (fictional).</li>
          </ul>
        </TabPanel>
      </div>
      <ConfirmationDialog
        open={confirmRemove}
        title={`Remove ${record.reference}?`}
        description="The Lab forgets this fictional record. Nothing is sent anywhere."
        confirmLabel="Remove"
        destructive
        onConfirm={() => {
          setConfirmRemove(false);
          onRemove(record.id);
        }}
        onCancel={() => setConfirmRemove(false)}
      />
    </div>
  );
}
