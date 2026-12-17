import { LIVE_TYPES, type LiveChange, type LiveType } from "../shared/ipc.types";

/**
 * Main-process subscriber for the API's live-update stream
 * (GET /live-updates, Server-Sent Events). The stream only says that a record
 * changed; screens refetch through the normal, permission-checked routes.
 *
 * One connection at a time, for the active company only. It reconnects with
 * backoff after a dropped connection and then announces a resync, so the
 * screen refetches once and nothing missed meanwhile stays stale. It stops
 * for good, until the company or sign-in changes, when the API refuses the
 * stream (401, 403), does not offer it (404) or ends it (session or access
 * ended); the normal requests then surface the reason.
 */
export interface LiveUpdateDeps {
  /** The configured API base, ending in /api/v1. */
  baseUrl: string;
  /** Session headers, as the central client sends them. */
  headers: () => Readonly<Record<string, string>>;
  emit: (change: LiveChange) => void;
  transport?: typeof fetch;
  /** Reconnect delays: the first, and the ceiling it doubles towards. */
  retryMs?: { first: number; max: number };
  /** No bytes for this long (the API sends a keep-alive every 25 s) means the connection is dead. */
  idleMs?: number;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ACTIONS = new Set(["created", "updated", "deleted"]);
const MAX_PENDING_BYTES = 65536;

/** A checked change notice, or null for anything outside the contract. */
export function parseChange(data: string): LiveChange | null {
  let value: unknown;
  try {
    value = JSON.parse(data);
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null) return null;
  const v = value as Record<string, unknown>;
  if (
    !LIVE_TYPES.includes(v.type as LiveType) ||
    !ACTIONS.has(String(v.action)) ||
    typeof v.id !== "string" ||
    !UUID.test(v.id)
  )
    return null;
  return {
    type: v.type as LiveType,
    action: v.action as "created" | "updated" | "deleted",
    id: v.id.toLowerCase(),
  };
}

export class LiveUpdates {
  private organizationId: string | null = null;
  /** Bumped on every follow/stop; a loop whose generation is stale exits. */
  private generation = 0;
  private controller: AbortController | null = null;
  private wake: (() => void) | null = null;

  constructor(private readonly deps: LiveUpdateDeps) {}

  /** Follow the given company, or nothing. Repeated calls for the same company are no-ops. */
  follow(organizationId: string | null): void {
    if (organizationId === this.organizationId) return;
    this.stop();
    this.organizationId = organizationId;
    if (organizationId) void this.run(this.generation, organizationId);
  }

  stop(): void {
    this.generation++;
    this.organizationId = null;
    this.controller?.abort();
    this.controller = null;
    this.wake?.();
  }

  private async run(generation: number, organizationId: string) {
    const retry = this.deps.retryMs ?? { first: 1000, max: 30000 };
    let delay = retry.first;
    let connectedBefore = false;
    while (generation === this.generation) {
      const outcome = await this.connect(organizationId, connectedBefore);
      if (generation !== this.generation || outcome === "stop") return;
      if (outcome === "connected") {
        connectedBefore = true;
        delay = retry.first;
      }
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, delay);
        this.wake = () => {
          clearTimeout(timer);
          resolve();
        };
      });
      this.wake = null;
      delay = Math.min(delay * 2, retry.max);
    }
  }

  /**
   * One connection. "connected" once the stream opened (and later dropped),
   * "failed" when it could not open, "stop" when it must not be retried.
   */
  private async connect(
    organizationId: string,
    reconnecting: boolean,
  ): Promise<"connected" | "failed" | "stop"> {
    const controller = new AbortController();
    this.controller = controller;
    const idleMs = this.deps.idleMs ?? 60000;
    let idle: ReturnType<typeof setTimeout> | undefined;
    const touch = () => {
      clearTimeout(idle);
      idle = setTimeout(() => controller.abort(), idleMs);
    };
    touch();
    let opened = false;
    try {
      const response = await (this.deps.transport ?? fetch)(
        `${this.deps.baseUrl}/live-updates?${new URLSearchParams({ organizationId })}`,
        {
          headers: { accept: "text/event-stream", ...this.deps.headers() },
          signal: controller.signal,
          redirect: "error",
          credentials: "omit",
        },
      );
      if ([401, 403, 404].includes(response.status)) {
        await response.body?.cancel().catch(() => undefined);
        return "stop";
      }
      if (
        !response.ok ||
        !response.body ||
        !/^text\/event-stream/.test(response.headers.get("content-type") ?? "")
      ) {
        await response.body?.cancel().catch(() => undefined);
        return "failed";
      }
      // Anything that changed while disconnected: refetch what is on screen.
      opened = true;
      if (reconnecting) this.deps.emit({ type: "all", action: "resync", id: null });
      const reader = response.body.getReader();
      // Aborting (stop, idle) must end a pending read whatever the transport does.
      controller.signal.addEventListener("abort", () => {
        reader.cancel().catch(() => undefined);
      });
      const decoder = new TextDecoder();
      let pending = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) return "connected";
        touch();
        pending += decoder.decode(value, { stream: true }).replace(/\r\n?/g, "\n");
        let cut: number;
        while ((cut = pending.indexOf("\n\n")) >= 0) {
          const frame = pending.slice(0, cut);
          pending = pending.slice(cut + 2);
          if (this.handle(frame) === "end") {
            controller.abort();
            return "stop";
          }
        }
        if (pending.length > MAX_PENDING_BYTES) return "connected";
      }
    } catch {
      // stop() clears this.controller before aborting; an idle abort does not.
      if (this.controller !== controller) return "stop";
      return opened ? "connected" : "failed";
    } finally {
      clearTimeout(idle);
      controller.abort();
      if (this.controller === controller) this.controller = null;
    }
  }

  private handle(frame: string): "end" | void {
    let event = "message";
    const data: string[] = [];
    for (const line of frame.split("\n")) {
      if (line.startsWith(":")) continue;
      const colon = line.indexOf(":");
      const field = colon < 0 ? line : line.slice(0, colon);
      const value = colon < 0 ? "" : line.slice(colon + 1).replace(/^ /, "");
      if (field === "event") event = value;
      else if (field === "data") data.push(value);
    }
    if (event === "end") return "end";
    if (event === "resync")
      this.deps.emit({ type: "all", action: "resync", id: null });
    else if (event === "change") {
      const change = parseChange(data.join("\n"));
      if (change) this.deps.emit(change);
    }
  }
}
