import { useState } from "react";
import { Button } from "../components/Button";
import { EmptyState } from "../components/EmptyState";
import { StatusBadge } from "../components/StatusBadge";
import { ConfirmationDialog } from "../ui/ConfirmationDialog";
import { DateInput } from "../ui/DateInput";
import { EntityPicker } from "../ui/EntityPicker";
import type { GridRow } from "../ui/grid/types";
import { newGridRow } from "../ui/grid/TransactionGrid";
import { RecordHeader } from "../ui/RecordHeader";
import { RecordToolbar } from "../ui/RecordToolbar";
import { TabPanel, Tabs } from "../ui/Tabs";
import { TextInput } from "../ui/TextInput";
import { DEMO_STATUS, blankLine, demoParties, type DemoLine, type DemoRecord } from "./demo-data";
import { DemoGrid, demoTotal, validateDemoRows } from "./DemoGrid";

export interface DemoRecordWorkspaceProps {
  record: DemoRecord;
  onApply: (record: DemoRecord) => void;
  onDuplicate: (record: DemoRecord) => void;
  onRemove: (id: string) => void;
  onBack: () => void;
}

const TABS = [
  { id: "general", label: "General" },
  { id: "related", label: "Related", count: 0 },
  { id: "activity", label: "Activity", count: 2 },
];

interface FieldErrors {
  reference?: string;
  date?: string;
  party?: string;
}

/**
 * Record workspace: header with status and actions, tabs for context, a
 * compact field row and dense line entry. Demonstrates LIST → RECORD →
 * RELATED CONTEXT → ACTIONS with fictional local data only.
 */
export function DemoRecordWorkspace({ record, onApply, onDuplicate, onRemove, onBack }: DemoRecordWorkspaceProps) {
  const [tab, setTab] = useState("general");
  const [reference, setReference] = useState(record.reference);
  const [name, setName] = useState(record.name);
  const [date, setDate] = useState(record.date);
  const [partyId, setPartyId] = useState<string | null>(record.partyId);
  const [notes, setNotes] = useState(record.notes);
  const [lines, setLines] = useState<GridRow<DemoLine>[]>(
    record.lines.length ? record.lines : [newGridRow(blankLine())],
  );
  const [errors, setErrors] = useState<FieldErrors>({});
  /** Inline errors clear as soon as the affected control changes. */
  const clearError = (field: keyof FieldErrors) =>
    setErrors((current) => (current[field] ? { ...current, [field]: undefined } : current));
  const [dialog, setDialog] = useState<"discard" | "remove" | null>(null);

  const dirty =
    reference !== record.reference ||
    name !== record.name ||
    date !== record.date ||
    partyId !== record.partyId ||
    notes !== record.notes ||
    lines !== record.lines;

  const apply = () => {
    const next: FieldErrors = {};
    if (reference.trim() === "") next.reference = "Enter a reference.";
    if (date === "") next.date = "Choose a date.";
    if (!partyId) next.party = "Choose a party.";
    const validatedLines = validateDemoRows(lines);
    setErrors(next);
    setLines(validatedLines);
    if (Object.keys(next).length || validatedLines.some((row) => row.errors)) return;
    onApply({
      ...record,
      reference: reference.trim(),
      name: name.trim() || reference.trim(),
      date,
      partyId,
      notes,
      lines: validatedLines,
      amount: demoTotal(validatedLines),
    });
  };

  const status = DEMO_STATUS[record.status];

  return (
    <div className="record">
      <RecordHeader
        title={record.reference}
        subtitle={demoParties.find((party) => party.id === record.partyId)?.label ?? "No party"}
        status={<StatusBadge tone={status.tone}>{status.label}</StatusBadge>}
        back={{ label: "Demo records", onSelect: () => (dirty ? setDialog("discard") : onBack()) }}
        meta={dirty ? "Unsaved demo changes" : "No changes"}
        actions={
          <RecordToolbar
            primary={{ id: "apply", label: "Apply changes (demo)", onSelect: apply }}
            secondary={[{ id: "discard", label: "Discard", onSelect: () => (dirty ? setDialog("discard") : onBack()) }]}
            destructive={{ id: "remove", label: "Remove", onSelect: () => setDialog("remove") }}
            overflow={[
              { id: "duplicate", label: "Duplicate (demo)", onSelect: () => onDuplicate(record) },
              { id: "reset", label: "Reset lines (demo)", onSelect: () => setLines([newGridRow(blankLine())]) },
            ]}
          />
        }
      />
      <div className="record-body">
        <Tabs tabs={TABS} value={tab} onChange={setTab} label="Record sections" idPrefix="demo-record" />
        <TabPanel id="general" active={tab === "general"} idPrefix="demo-record">
          <div className="record-section">
            <div className="field-row field-row--fixed">
              <TextInput
                label="Reference"
                value={reference}
                onChange={(next) => {
                  setReference(next);
                  clearError("reference");
                }}
                required
                error={errors.reference}
              />
              <TextInput label="Name" value={name} onChange={setName} placeholder="Defaults to the reference" />
              <DateInput
                label="Date"
                value={date}
                onChange={(next) => {
                  setDate(next);
                  clearError("date");
                }}
                required
                error={errors.date}
              />
              <EntityPicker
                label="Party"
                value={partyId}
                options={demoParties}
                onChange={(next) => {
                  setPartyId(next);
                  clearError("party");
                }}
                required
                error={errors.party}
                placeholder="Choose a party"
              />
            </div>
            <TextInput label="Notes" value={notes} onChange={setNotes} help="Free text kept with the demo record." />
            <div>
              <h2 className="section-heading">Lines</h2>
              <DemoGrid rows={lines} onChange={setLines} maxHeight="320px" />
            </div>
            <div className="record-footer">
              <span className="topbar__meta">
                Tab moves through every cell; Enter moves to the next editable cell and adds a row at the end.
              </span>
              <div className="btn-row">
                <Button variant="secondary" size="sm" onClick={() => (dirty ? setDialog("discard") : onBack())}>
                  Discard
                </Button>
                <Button variant="primary" size="sm" onClick={apply}>
                  Apply changes (demo)
                </Button>
              </div>
            </div>
          </div>
        </TabPanel>
        <TabPanel id="related" active={tab === "related"} idPrefix="demo-record">
          <EmptyState
            title="No related demo items"
            text="Future phases will list related records here; this tab only demonstrates the pattern."
            size="compact"
          />
        </TabPanel>
        <TabPanel id="activity" active={tab === "activity"} idPrefix="demo-record">
          <dl className="meta-list">
            <dt>Created (demo)</dt>
            <dd>Fictional record seeded by the Lab.</dd>
            <dt>Opened (demo)</dt>
            <dd>Opened from the demo work list in this session.</dd>
          </dl>
        </TabPanel>
      </div>

      <ConfirmationDialog
        open={dialog === "discard"}
        title="Discard demo changes?"
        description="Unapplied edits to this demo record will be lost. Nothing is stored anywhere."
        confirmLabel="Discard changes"
        cancelLabel="Keep editing"
        onConfirm={() => {
          setDialog(null);
          onBack();
        }}
        onCancel={() => setDialog(null)}
      />
      <ConfirmationDialog
        open={dialog === "remove"}
        title={`Remove ${record.reference}?`}
        description="This removes the fictional record from the Lab's in-memory list. It cannot be undone in this session."
        confirmLabel="Remove record"
        destructive
        onConfirm={() => {
          setDialog(null);
          onRemove(record.id);
        }}
        onCancel={() => setDialog(null)}
      />
    </div>
  );
}
