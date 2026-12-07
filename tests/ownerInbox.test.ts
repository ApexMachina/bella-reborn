import { describe, expect, it } from "vitest";
import { buildMessageRecord } from "../web/src/owner/messageExtractor";
import { createMemoryInbox, handleInboxRequest } from "../worker/src/relay/inbox";
import { renderOwnerPage } from "../worker/src/relay/ownerPage";
import type { MessageRecord } from "../shared/types";

function card(overrides: Partial<MessageRecord> = {}): MessageRecord {
  const record = buildMessageRecord(
    {
      callerName: "Test Caller",
      phone: "555-1234",
      reason: "Oil change",
      urgency: "urgent",
      suggestedReply: "Call them back about the oil change.",
    },
    [{ role: "caller", text: "I need an oil change" }]
  );
  return { ...record, ...overrides };
}

describe("owner message page", () => {
  it("shows name, callback number, reason, urgency, and suggested reply", () => {
    const html = renderOwnerPage([card()]);
    expect(html).toContain("Test Caller");
    expect(html).toContain("Callback number:");
    expect(html).toContain("555-1234");
    expect(html).toContain("Oil change");
    expect(html).toContain("urgent");
    expect(html).toContain("Call them back about the oil change.");
  });

  it("escapes card fields", () => {
    const html = renderOwnerPage([card({ callerName: `<script>alert("x")</script>` })]);
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
  });

  it("stores a card and renders it on GET /owner", async () => {
    const store = createMemoryInbox();
    const record = card();
    const posted = await handleInboxRequest(
      new Request("https://inbox.internal/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(record),
      }),
      store
    );
    expect(posted.status).toBe(200);

    const again = { ...record, phone: "555-9999" };
    await handleInboxRequest(
      new Request("https://inbox.internal/messages", {
        method: "POST",
        body: JSON.stringify(again),
      }),
      store
    );
    expect(await store.list()).toHaveLength(1);
    expect((await store.list())[0]?.phone).toBe("555-9999");

    const page = await handleInboxRequest(new Request("https://bella.example/owner"), store);
    expect(page.status).toBe(200);
    expect(page.headers.get("Content-Type")).toContain("text/html");
    const html = await page.text();
    expect(html).toContain("555-9999");
    expect(html).toContain("Suggested reply:");

    const json = await handleInboxRequest(new Request("https://bella.example/api/messages"), store);
    const body = (await json.json()) as { messages: MessageRecord[] };
    expect(body.messages).toHaveLength(1);
  });

  it("renders an empty inbox", async () => {
    const page = await handleInboxRequest(new Request("https://bella.example/owner"), createMemoryInbox());
    expect(await page.text()).toContain("No messages yet");
  });
});
