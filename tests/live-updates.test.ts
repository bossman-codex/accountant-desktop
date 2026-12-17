import { describe, expect, it, vi } from "vitest";
import { LiveUpdates } from "../src/api/live-updates";
import type { LiveChange } from "../src/shared/ipc.types";

const ORG = "11111111-1111-4111-8111-111111111111";
const OTHER = "33333333-3333-4333-8333-333333333333";
const ID = "22222222-2222-4222-8222-222222222222";
const BASE = "http://127.0.0.1:3001/api/v1";

/** A Server-Sent Events response the test writes to. */
function eventStream() {
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      controller = c;
    },
  });
  const encoder = new TextEncoder();
  return {
    response: new Response(body, {
      status: 200,
      headers: { "content-type": "text/event-stream; charset=utf-8" },
    }),
    send: (text: string) => controller.enqueue(encoder.encode(text)),
    close: () => controller.close(),
  };
}

function setup(
  responses: Response[],
  options: { idleMs?: number } = {},
) {
  const emitted: LiveChange[] = [];
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const transport = vi.fn((url: string, init: RequestInit) => {
    calls.push({ url, init });
    const next = responses.shift();
    if (next) return Promise.resolve(next);
    // No more scripted responses: wait until aborted, like a slow server.
    return new Promise<Response>((_, reject) =>
      init.signal?.addEventListener("abort", () =>
        reject(new Error("aborted")),
      ),
    );
  });
  const live = new LiveUpdates({
    baseUrl: BASE,
    headers: () => ({ authorization: "Bearer test-session" }),
    emit: (change) => emitted.push(change),
    transport: transport as unknown as typeof fetch,
    retryMs: { first: 5, max: 20 },
    idleMs: options.idleMs ?? 5000,
  });
  return { live, emitted, calls, transport };
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe("live updates in the main process", () => {
  it("forwards checked change notices and drops everything else", async () => {
    const stream = eventStream();
    const { live, emitted, calls } = setup([stream.response]);
    live.follow(ORG);
    stream.send("retry: 5000\n\n: keep-alive\n\n");
    stream.send(
      `id: 1\nevent: change\ndata: {"type":"customer","id":"${ID}","action":"updated","branchId":null}\n\n`,
    );
    // Unknown type, bad JSON, missing id: never reach the screens.
    stream.send(
      `event: change\ndata: {"type":"password","id":"${ID}","action":"updated"}\n\n`,
    );
    stream.send("event: change\ndata: not json\n\n");
    stream.send(`event: change\ndata: {"type":"invoice","action":"created"}\n\n`);
    // CRLF line endings and an upper-case id are normalised.
    stream.send(
      `event: change\r\ndata: {"type":"invoice","id":"${ID.toUpperCase()}","action":"created"}\r\n\r\n`,
    );
    await vi.waitFor(() => expect(emitted).toHaveLength(2));
    expect(emitted).toEqual([
      { type: "customer", id: ID, action: "updated" },
      { type: "invoice", id: ID, action: "created" },
    ]);
    expect(calls[0]!.url).toBe(`${BASE}/live-updates?organizationId=${ORG}`);
    expect(calls[0]!.init.headers).toMatchObject({
      accept: "text/event-stream",
      authorization: "Bearer test-session",
    });
    expect(calls[0]!.init.redirect).toBe("error");
    live.stop();
  });

  it("reconnects after a dropped connection and asks screens to refetch once", async () => {
    const first = eventStream();
    const second = eventStream();
    const { live, emitted, calls } = setup([first.response, second.response]);
    live.follow(ORG);
    first.send(
      `event: change\ndata: {"type":"bill","id":"${ID}","action":"deleted"}\n\n`,
    );
    await vi.waitFor(() => expect(emitted).toHaveLength(1));
    first.close();
    await vi.waitFor(() => expect(calls).toHaveLength(2));
    await vi.waitFor(() =>
      expect(emitted).toContainEqual({ type: "all", action: "resync", id: null }),
    );
    live.stop();
  });

  it("treats a silent connection as dropped", async () => {
    const quiet = eventStream();
    const next = eventStream();
    const { live, calls, emitted } = setup([quiet.response, next.response], {
      idleMs: 30,
    });
    live.follow(ORG);
    // Each silent connection is dropped and opened again.
    await vi.waitFor(() => expect(calls.length).toBeGreaterThanOrEqual(2));
    await vi.waitFor(() =>
      expect(emitted).toContainEqual({ type: "all", action: "resync", id: null }),
    );
    live.stop();
  });

  it("stops for good when the API refuses the stream or ends it", async () => {
    for (const status of [401, 403, 404]) {
      const { live, transport } = setup([new Response(null, { status })]);
      live.follow(ORG);
      await pause(60);
      expect(transport).toHaveBeenCalledTimes(1);
      live.stop();
    }
    const stream = eventStream();
    const { live, transport, emitted } = setup([stream.response]);
    live.follow(ORG);
    stream.send('event: end\ndata: {"reason":"AUTH_SESSION_REVOKED"}\n\n');
    await pause(60);
    expect(transport).toHaveBeenCalledTimes(1);
    expect(emitted).toEqual([]);
    live.stop();
  });

  it("follows only the active company and disconnects when there is none", async () => {
    const a = eventStream();
    const b = eventStream();
    const { live, calls } = setup([a.response, b.response]);
    live.follow(ORG);
    live.follow(ORG);
    await vi.waitFor(() => expect(calls).toHaveLength(1));
    live.follow(OTHER);
    await vi.waitFor(() => expect(calls).toHaveLength(2));
    expect(calls[0]!.init.signal?.aborted).toBe(true);
    expect(calls[1]!.url).toContain(OTHER);
    live.follow(null);
    expect(calls[1]!.init.signal?.aborted).toBe(true);
    await pause(40);
    expect(calls).toHaveLength(2);
  });
});
