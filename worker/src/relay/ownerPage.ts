import type { MessageRecord } from "../../../shared/types";

/**
 * Owner page for phone-call message cards. Same fields as the browser inbox:
 * name, callback number, reason, urgency, and suggested reply.
 */
export function renderOwnerPage(messages: MessageRecord[]): string {
  const cards = messages.length === 0
    ? `<p class="empty">No messages yet. Phone calls will appear here after Bella takes a message.</p>`
    : messages.map(renderCard).join("\n");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Bella — messages</title>
  <style>
    body { font-family: Georgia, serif; margin: 0; background: #f4efe6; color: #2b241c; }
    main { max-width: 40rem; margin: 0 auto; padding: 1.5rem; }
    h1 { font-size: 1.6rem; }
    .empty { color: #5c5146; }
    article { background: #fffdf8; border: 1px solid #d9cbb8; border-radius: 12px; padding: 1rem 1.1rem; margin: 0 0 1rem; }
    h2 { margin: 0 0 0.35rem; font-size: 1.2rem; }
    p { margin: 0.25rem 0; }
    .urgency { display: inline-block; padding: 0.1rem 0.45rem; border-radius: 999px; background: #efe4d4; font-size: 0.85rem; }
    .urgency-urgent { background: #f3d0c8; }
    .reply { margin-top: 0.6rem; }
  </style>
</head>
<body>
  <main>
    <h1>Messages</h1>
    ${cards}
  </main>
</body>
</html>`;
}

function renderCard(record: MessageRecord): string {
  const urgency = escapeHtml(record.urgency);
  return `<article class="message-card" data-id="${escapeHtml(record.id)}">
  <h2>${escapeHtml(record.callerName)}</h2>
  <p>Callback number: <span class="phone">${escapeHtml(record.phone || "—")}</span></p>
  <p>Reason: <span class="reason">${escapeHtml(record.reason || "No reason given")}</span></p>
  <p>Urgency: <span class="urgency urgency-${urgency}">${urgency}</span></p>
  <p class="reply">Suggested reply: ${escapeHtml(record.suggestedReply || "—")}</p>
</article>`;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
