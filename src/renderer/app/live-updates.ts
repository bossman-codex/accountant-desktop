import type { LiveChange } from "../../shared/ipc.types";
import { getBridge } from "./bridge";

/**
 * Change notices for the active company, from the main process's live-update
 * stream. One bridge subscription, shared by every listener on screen; it is
 * dropped when the last listener leaves. Notices are hints only: listeners
 * refetch through the bridge, where every permission still applies.
 */
type Listener = (change: LiveChange) => void;

const listeners = new Set<Listener>();
let unsubscribe: (() => void) | null = null;

export function onLiveChange(listener: Listener): () => void {
  listeners.add(listener);
  if (!unsubscribe)
    unsubscribe =
      getBridge()?.liveUpdates?.subscribe((change) => {
        for (const each of [...listeners]) each(change);
      }) ?? null;
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && unsubscribe) {
      unsubscribe();
      unsubscribe = null;
    }
  };
}
