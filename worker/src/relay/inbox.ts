import type { MessageRecord, Urgency } from "../../../shared/types";
import { renderOwnerPage } from "./ownerPage";

export interface MessageStore {
  list(): Promise<MessageRecord[]>;
  add(record: MessageRecord): Promise<void>;
}

const URGENCIES: readonly Urgency[] = ["low", "normal", "urgent"];

/** In-memory store for tests. The Durable Object uses storage instead. */
export function createMemoryInbox(initial: MessageRecord[] = []): MessageStore {
  const messages = initial.map((record) => ({ ...record }));
  return {
    async list() {
      return messages.map((record) => ({ ...record }));
    },
    async add(record) {
      const index = messages.findIndex((item) => item.id === record.id);
      if (index >= 0) messages.splice(index, 1);
      messages.unshift({ ...record });
    },
  };
}

export async function handleInboxRequest(request: Request, store: MessageStore): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;

  if (request.method === "GET" && (path === "/owner" || path.endsWith("/owner"))) {
    const messages = await store.list();
    return new Response(renderOwnerPage(messages), {
      status: 200,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  }

  if (request.method === "GET" && path.endsWith("/messages")) {
    const messages = await store.list();
    return json({ messages }, 200);
  }

  if (request.method === "POST" && path.endsWith("/messages")) {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return json({ error: "bad_request" }, 400);
    }
    if (!isMessageRecord(body)) return json({ error: "bad_request" }, 400);
    await store.add(body);
    return json({ ok: true }, 200);
  }

  return json({ error: "not_found" }, 404);
}

function isMessageRecord(value: unknown): value is MessageRecord {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  if (typeof record.id !== "string" || record.id.length === 0) return false;
  if (typeof record.callerName !== "string") return false;
  if (typeof record.phone !== "string") return false;
  if (typeof record.reason !== "string") return false;
  if (typeof record.suggestedReply !== "string") return false;
  if (typeof record.urgency !== "string" || !URGENCIES.includes(record.urgency as Urgency)) return false;
  if (!Array.isArray(record.transcript)) return false;
  return true;
}

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}
