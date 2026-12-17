import { useEffect, useState } from "react";
import type { ApiError } from "../../shared/ipc.types";
import { Button } from "../components/Button";
import { InlineNotice } from "../components/InlineNotice";

/** The API refused a save because someone else saved the record first. */
export const isVersionConflict = (error: ApiError) =>
  error.code === "VERSION_CONFLICT";

/**
 * The record an editor is editing, as it was when the editor opened.
 *
 * Live updates refresh the record on screen while someone is editing it; the
 * form must not follow, or their typing would be overwritten, and the save
 * must carry the version they started from, or someone else's save would be
 * silently replaced. So the editor works from this snapshot, which changes
 * only when the editor opens or the person chooses to reload after a
 * conflict. `latest` is the record as currently shown; `refresh` refetches it
 * without leaving the page.
 */
export function useEditSnapshot<T extends { version?: number }>(
  open: boolean,
  latest: T | undefined,
  refresh?: () => void,
) {
  const [base, setBase] = useState<T | undefined>(latest);
  const [conflict, setConflict] = useState(false);
  const [waiting, setWaiting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setBase(latest);
    setConflict(false);
    setWaiting(false);
    // Only on opening: later refreshes must not reach the form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const newer =
    latest?.version !== undefined && latest.version !== base?.version;
  useEffect(() => {
    if (!waiting || !newer) return;
    setBase(latest);
    setConflict(false);
    setWaiting(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waiting, newer]);

  return {
    /** The record the form started from; its version goes with the save. */
    base,
    version: base?.version,
    conflict,
    waiting,
    /** Call when a save came back VERSION_CONFLICT. */
    markConflict: () => {
      setConflict(true);
      refresh?.();
    },
    /** Take the latest saved record, replacing what was typed. */
    reload: () => {
      if (newer) {
        setBase(latest);
        setConflict(false);
      } else {
        setWaiting(true);
        refresh?.();
      }
    },
  };
}

/** Shown in an editor whose save was refused because someone else saved first. */
export function VersionConflictNotice({
  noun,
  waiting,
  onReload,
}: {
  noun: string;
  waiting: boolean;
  onReload: () => void;
}) {
  return (
    <InlineNotice
      tone="warning"
      title={`Someone else changed this ${noun} after you opened it`}
      actions={
        <Button
          variant="secondary"
          size="sm"
          onClick={onReload}
          disabled={waiting}
        >
          {waiting ? "Loading their changes…" : "Reload"}
        </Button>
      }
    >
      Your changes here have not been saved. Reload to see their changes, then
      make your edit again.
    </InlineNotice>
  );
}
