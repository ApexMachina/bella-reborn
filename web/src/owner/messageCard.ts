/**
 * messageCard — renders a single MessageRecord as a DOM card element.
 * Returns a detached element ready to be appended to the owner view.
 */

import type { MessageRecord } from "../../../shared/types";

export interface MessageCardCallbacks {
  onPlay(record: MessageRecord): void;
  onMarkHandled(id: string): void;
  onDelete(id: string): void;
}

/** Build and return a card element for one message. */
export function createMessageCard(
  record: MessageRecord,
  callbacks: MessageCardCallbacks
): HTMLElement {
  const card = document.createElement("article");
  card.className = `message-card${record.handled ? " message-card--handled" : ""}`;
  card.dataset.id = record.id;
  card.setAttribute("aria-label", `Message from ${record.callerName}`);

  const ts = formatTimestamp(record.timestamp);
  const urgencyLabel = record.urgency.charAt(0).toUpperCase() + record.urgency.slice(1);

  card.innerHTML = /* html */ `
    <div class="message-card__header">
      <span class="message-card__name">${esc(record.callerName)}</span>
      <span class="message-card__phone">${esc(record.phone || "—")}</span>
      <span class="urgency-badge urgency-badge--${record.urgency}" aria-label="Urgency: ${urgencyLabel}">${urgencyLabel}</span>
      <span class="message-card__timestamp">${ts}</span>
    </div>
    <div class="message-card__body">
      <p class="message-card__reason">${esc(record.reason || "No reason given")}</p>
      ${record.suggestedReply
        ? `<p class="message-card__reply">💬 ${esc(record.suggestedReply)}</p>`
        : ""}
      <div class="message-card__actions">
        <button class="btn-play" type="button" aria-label="Play summary for ${esc(record.callerName)}">▶ Play</button>
        ${!record.handled
          ? `<button class="btn-mark" type="button" aria-label="Mark message from ${esc(record.callerName)} as handled">✓ Handled</button>`
          : `<span class="message-card__handled-badge" aria-label="Message handled">✓ Handled</span>`}
        <button class="btn-delete" type="button" aria-label="Delete message from ${esc(record.callerName)}">🗑 Delete</button>
      </div>
    </div>
  `;

  // Wire buttons.
  card.querySelector<HTMLButtonElement>(".btn-play")!
    .addEventListener("click", () => callbacks.onPlay(record));

  const markBtn = card.querySelector<HTMLButtonElement>(".btn-mark");
  if (markBtn) {
    markBtn.addEventListener("click", () => callbacks.onMarkHandled(record.id));
  }

  card.querySelector<HTMLButtonElement>(".btn-delete")!
    .addEventListener("click", () => callbacks.onDelete(record.id));

  return card;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function esc(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatTimestamp(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}
