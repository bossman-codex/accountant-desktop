import { useState } from "react";
import { newGridRow } from "../ui/grid/TransactionGrid";
import { TabPanel, Tabs } from "../ui/Tabs";
import { blankLine, initialDemoRecords, type DemoRecord } from "./demo-data";
import { DemoRecordWorkspace } from "./DemoRecord";
import { DemoWorkList } from "./DemoWorkList";
import { SheetSection } from "./SheetSection";
import { DialogsSection, GridSection, InputsSection, PickerSection, StatesSection, TableSection } from "./sections";

const SECTIONS = [
  { id: "sheet", label: "Sheet" },
  { id: "worklist", label: "Work list → record" },
  { id: "grid", label: "Transaction grid" },
  { id: "picker", label: "Entity picker" },
  { id: "inputs", label: "Inputs & validation" },
  { id: "table", label: "Table states" },
  { id: "dialogs", label: "Dialogs" },
  { id: "states", label: "States & badges" },
];

/**
 * Development-only Component Lab. Everything shown is fictional, in-memory
 * and reset on restart. It is routed only in development builds and is not a
 * production module.
 */
export function LabPage() {
  const [section, setSection] = useState("sheet");
  const [records, setRecords] = useState<DemoRecord[]>(initialDemoRecords);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const openRecord = records.find((record) => record.id === openId) ?? null;

  const createRecord = () => {
    const sequence = records.length + 1;
    const record: DemoRecord = {
      id: `rec-local-${sequence}-${Date.now().toString(36)}`,
      reference: `DEMO-${String(sequence).padStart(3, "0")}`,
      name: "",
      date: "",
      status: "draft",
      partyId: null,
      notes: "",
      lines: [newGridRow(blankLine())],
      amount: "0",
    };
    setRecords((current) => [...current, record]);
    setSelectedId(record.id);
    setOpenId(record.id);
  };

  if (openRecord) {
    return (
      <DemoRecordWorkspace
        key={openRecord.id}
        record={openRecord}
        onBack={() => setOpenId(null)}
        onApply={(next) => {
          setRecords((current) => current.map((record) => (record.id === next.id ? next : record)));
          setSelectedId(next.id);
          setOpenId(null);
        }}
        onDuplicate={(source) => {
          const copy: DemoRecord = {
            ...source,
            id: `${source.id}-copy-${Date.now().toString(36)}`,
            reference: `${source.reference}-COPY`,
            status: "draft",
            lines: source.lines.map((line) => newGridRow({ ...line.values })),
          };
          setRecords((current) => [...current, copy]);
          setSelectedId(copy.id);
          setOpenId(copy.id);
        }}
        onRemove={(id) => {
          setRecords((current) => current.filter((record) => record.id !== id));
          setSelectedId(null);
          setOpenId(null);
        }}
      />
    );
  }

  return (
    <div className="page lab">
      <div className="lab__bar">
        <div className="lab__heading">
          <h1 className="page-header__title">UI Lab</h1>
          <span className="lab__note">Development only · fictional in-memory data · nothing is sent to the accounting service</span>
        </div>
        <Tabs tabs={SECTIONS} value={section} onChange={setSection} label="Lab sections" idPrefix="lab" className="lab__tabs" />
      </div>
      <TabPanel id="sheet" active={section === "sheet"} idPrefix="lab" className="lab__panel lab__panel--sheet">
        <SheetSection />
      </TabPanel>
      <TabPanel id="worklist" active={section === "worklist"} idPrefix="lab" className="lab__panel lab__panel--flush">
        <DemoWorkList records={records} selectedId={selectedId} onSelect={setSelectedId} onOpen={setOpenId} onNew={createRecord} />
      </TabPanel>
      <TabPanel id="grid" active={section === "grid"} idPrefix="lab" className="lab__panel">
        <GridSection />
      </TabPanel>
      <TabPanel id="picker" active={section === "picker"} idPrefix="lab" className="lab__panel">
        <PickerSection />
      </TabPanel>
      <TabPanel id="inputs" active={section === "inputs"} idPrefix="lab" className="lab__panel">
        <InputsSection />
      </TabPanel>
      <TabPanel id="table" active={section === "table"} idPrefix="lab" className="lab__panel">
        <TableSection />
      </TabPanel>
      <TabPanel id="dialogs" active={section === "dialogs"} idPrefix="lab" className="lab__panel">
        <DialogsSection />
      </TabPanel>
      <TabPanel id="states" active={section === "states"} idPrefix="lab" className="lab__panel">
        <StatesSection />
      </TabPanel>
    </div>
  );
}
