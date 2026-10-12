import { useState } from "react";
import { TabPanel, Tabs } from "../ui/Tabs";
import { initialDemoRecords, type DemoRecord } from "./demo-data";
import { DemoForm } from "./DemoForm";
import { DemoRecordWorkspace } from "./DemoRecord";
import { DemoWorkList } from "./DemoWorkList";
import {
  DialogsSection,
  InputsSection,
  PickerSection,
  StatesSection,
  TableSection,
} from "./sections";

const SECTIONS = [
  { id: "worklist", label: "Table → record → form" },
  { id: "picker", label: "Entity picker" },
  { id: "inputs", label: "Inputs & validation" },
  { id: "table", label: "Table states" },
  { id: "dialogs", label: "Dialogs" },
  { id: "states", label: "States & badges" },
];

/**
 * Development-only Component Lab. Everything shown is fictional, in-memory
 * and reset on restart. It demonstrates the approved interaction model —
 * tables browse and review records, structured forms create and edit them,
 * and multi-line entry uses a line-item form with a review table. It is
 * routed only in development builds and is not a production module.
 */
export function LabPage() {
  const [section, setSection] = useState("worklist");
  const [records, setRecords] = useState<DemoRecord[]>(initialDemoRecords);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [mode, setMode] = useState<"list" | "record" | "form">("list");
  const openRecord = records.find((record) => record.id === openId) ?? null;

  const applyRecord = (next: DemoRecord) => {
    setRecords((current) =>
      current.some((record) => record.id === next.id)
        ? current.map((record) => (record.id === next.id ? next : record))
        : [...current, next],
    );
    setSelectedId(next.id);
    setOpenId(next.id);
    setMode("record");
  };

  if (mode === "form")
    return (
      <DemoForm
        key={openRecord?.id ?? "new"}
        record={openRecord}
        onCancel={() => setMode(openRecord ? "record" : "list")}
        onSave={applyRecord}
      />
    );

  if (mode === "record" && openRecord)
    return (
      <DemoRecordWorkspace
        key={openRecord.id}
        record={openRecord}
        onBack={() => {
          setOpenId(null);
          setMode("list");
        }}
        onEdit={() => setMode("form")}
        onDuplicate={(source) => {
          const copy: DemoRecord = {
            ...source,
            id: `${source.id}-copy-${Date.now().toString(36)}`,
            reference: `${source.reference}-COPY`,
            status: "draft",
            lines: source.lines.map((line) => ({
              ...line,
              key: `${line.key}-copy`,
            })),
          };
          applyRecord(copy);
        }}
        onRemove={(id) => {
          setRecords((current) => current.filter((record) => record.id !== id));
          setSelectedId(null);
          setOpenId(null);
          setMode("list");
        }}
      />
    );

  return (
    <div className="page lab">
      <div className="lab__bar">
        <div className="lab__heading">
          <h1 className="page-header__title">UI Lab</h1>
          <span className="lab__note">
            Development only · fictional in-memory data · nothing is sent to the
            accounting service
          </span>
        </div>
        <Tabs
          tabs={SECTIONS}
          value={section}
          onChange={setSection}
          label="Lab sections"
          idPrefix="lab"
          className="lab__tabs"
        />
      </div>
      <TabPanel
        id="worklist"
        active={section === "worklist"}
        idPrefix="lab"
        className="lab__panel lab__panel--flush"
      >
        <DemoWorkList
          records={records}
          selectedId={selectedId}
          onSelect={setSelectedId}
          onOpen={(id) => {
            setOpenId(id);
            setMode("record");
          }}
          onNew={() => {
            setOpenId(null);
            setMode("form");
          }}
        />
      </TabPanel>
      <TabPanel
        id="picker"
        active={section === "picker"}
        idPrefix="lab"
        className="lab__panel"
      >
        <PickerSection />
      </TabPanel>
      <TabPanel
        id="inputs"
        active={section === "inputs"}
        idPrefix="lab"
        className="lab__panel"
      >
        <InputsSection />
      </TabPanel>
      <TabPanel
        id="table"
        active={section === "table"}
        idPrefix="lab"
        className="lab__panel"
      >
        <TableSection />
      </TabPanel>
      <TabPanel
        id="dialogs"
        active={section === "dialogs"}
        idPrefix="lab"
        className="lab__panel"
      >
        <DialogsSection />
      </TabPanel>
      <TabPanel
        id="states"
        active={section === "states"}
        idPrefix="lab"
        className="lab__panel"
      >
        <StatesSection />
      </TabPanel>
    </div>
  );
}
