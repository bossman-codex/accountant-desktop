import { useState } from "react";
import type {
  CustomerDocument,
  DocumentRef,
} from "../../shared/document.types";
import { Button } from "../components/Button";
import { InlineNotice } from "../components/InlineNotice";
import { Dialog } from "../ui/Dialog";
import { TextArea } from "../ui/TextArea";
import { TextInput } from "../ui/TextInput";
import { useToasts } from "../ui/Toasts";
import { useDesktop } from "./hooks";
import { describeMasterDataError } from "../master-data/errors";

/**
 * Print, download and send for a customer-facing document.
 *
 * All three are delivery, never accounting: they read a document the books
 * already decided and change nothing. The desktop never builds the document
 * itself — it names the record, and the main process renders the authoritative
 * view model the service returns.
 */
export function DocumentActions({
  reference,
  label,
  /** Suggested recipient; the customer's record is never changed by sending. */
  defaultEmail,
  /** Drafts may be previewed, but never sent to a customer. */
  sendable = true,
  size = "sm",
}: {
  reference: DocumentRef;
  /** "invoice" or "receipt", for the wording. */
  label: string;
  defaultEmail?: string | null;
  sendable?: boolean;
  size?: "sm" | "default";
}) {
  const desktop = useDesktop();
  const toasts = useToasts();
  const [busy, setBusy] = useState<"print" | "save" | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const run = async (action: "print" | "save") => {
    if (!desktop || busy) return;
    setBusy(action);
    setFailure(null);
    const result =
      action === "print"
        ? await desktop.documents.print(reference)
        : await desktop.documents.save(reference);
    setBusy(null);
    if (!result.ok) return setFailure(describeMasterDataError(result.error));
    if (action === "save" && "saved" in result.data && result.data.saved)
      toasts.confirm(`${label} downloaded`, result.data.fileName);
  };

  return (
    <>
      {failure ? <InlineNotice tone="danger" title={failure} /> : null}
      <Button
        variant="secondary"
        size={size}
        disabled={busy !== null}
        onClick={() => void run("print")}
      >
        {busy === "print" ? "Preparing…" : "Print"}
      </Button>
      <Button
        variant="secondary"
        size={size}
        disabled={busy !== null}
        onClick={() => void run("save")}
      >
        {busy === "save" ? "Preparing…" : "Download PDF"}
      </Button>
      {sendable ? (
        <Button
          variant="secondary"
          size={size}
          disabled={busy !== null}
          onClick={() => setSending(true)}
        >
          Send
        </Button>
      ) : null}
      <SendDialog
        open={sending}
        reference={reference}
        label={label}
        defaultEmail={defaultEmail ?? null}
        onClose={() => setSending(false)}
        onSent={(to) => {
          setSending(false);
          // "Sent" means the service accepted it. Nothing claims delivery.
          toasts.confirm(`${label} sent`, `Emailed to ${to}.`);
        }}
      />
    </>
  );
}

function SendDialog({
  open,
  reference,
  label,
  defaultEmail,
  onClose,
  onSent,
}: {
  open: boolean;
  reference: DocumentRef;
  label: string;
  defaultEmail: string | null;
  onClose: () => void;
  onSent: (to: string) => void;
}) {
  const desktop = useDesktop();
  const [document, setDocument] = useState<CustomerDocument | null>(null);
  const [to, setTo] = useState("");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preparedFor, setPreparedFor] = useState<string | null>(null);

  // Read the document once the dialog opens, so the subject names the real
  // business number and the attachment is described accurately.
  if (open && desktop && preparedFor !== reference.id) {
    setPreparedFor(reference.id);
    setError(null);
    void desktop.documents.get(reference).then((result) => {
      if (!result.ok) return setError(describeMasterDataError(result.error));
      setDocument(result.data);
      // The customer's own address, as the books hold it, unless the caller
      // suggested one.
      setTo(defaultEmail ?? result.data.customer.email ?? "");
      const company = result.data.company.name;
      setSubject(
        result.data.kind === "invoice"
          ? `Invoice ${result.data.number} from ${company}`
          : `Payment receipt ${result.data.number} from ${company}`,
      );
      setMessage(
        result.data.kind === "invoice"
          ? "Please find your invoice attached."
          : "Thank you — please find your receipt attached.",
      );
    });
  }

  const send = async () => {
    if (!desktop || busy) return;
    setBusy(true);
    setError(null);
    const result = await desktop.documents.send({
      document: reference,
      to: to.trim(),
      subject: subject.trim(),
      message,
    });
    setBusy(false);
    // A failed send leaves the books exactly as they were; the service says so.
    if (!result.ok) return setError(describeMasterDataError(result.error));
    onSent(result.data.to);
  };

  const noEmail =
    document !== null && !document.customer.email && to.trim() === "";

  return (
    <Dialog
      open={open}
      onClose={busy ? () => undefined : onClose}
      title={`Send ${label.toLowerCase()}`}
      description={
        document ? `${document.number} will be attached as a PDF.` : undefined
      }
      dismissible
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="primary"
            onClick={() => void send()}
            disabled={busy || to.trim() === "" || subject.trim() === ""}
          >
            {busy ? "Sending…" : "Send"}
          </Button>
        </>
      }
    >
      <div className="identity-form">
        {error ? <InlineNotice tone="danger" title={error} /> : null}
        {noEmail ? (
          <InlineNotice
            tone="info"
            title="This customer has no email address on file"
          >
            Enter where this should go. The customer's own record is not changed
            by sending.
          </InlineNotice>
        ) : null}
        <TextInput
          label="To"
          value={to}
          onChange={setTo}
          type="email"
          inputMode="email"
          required
          disabled={busy}
          maxLength={254}
          help="Sending here does not change the customer's saved email address."
        />
        <TextInput
          label="Subject"
          value={subject}
          onChange={setSubject}
          required
          disabled={busy}
          maxLength={300}
        />
        <TextArea
          label="Message"
          value={message}
          onChange={setMessage}
          rows={3}
          disabled={busy}
          maxLength={5000}
        />
        {document ? (
          <p className="field__help">Attachment: {document.fileName}</p>
        ) : null}
      </div>
    </Dialog>
  );
}
