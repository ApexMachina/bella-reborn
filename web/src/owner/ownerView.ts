/**
 * ownerView — the owner's message inbox.
 *
 * Reads MessageRecord[] from localStorage ("bella.messages"), renders cards
 * newest-first, and listens for storage events to refresh without a reload.
 *
 * Also handles: play summary, mark handled, delete.
 */

import { createMessageCard } from "./messageCard";
import type { MessageRecord } from "../../../shared/types";

export interface OwnerViewCallbacks {
  onBack(): void;
  /** Called whenever the message count changes (for LED/counter sync). */
  onMessagesChanged(): void;
}

export interface OwnerView {
  /** Render into container and show it. */
  show(): void;
  /** Hide the view. */
  hide(): void;
}

export function createOwnerView(
  container: HTMLElement,
  callbacks: OwnerViewCallbacks
): OwnerView {
  container.innerHTML = buildHTML();
  container.setAttribute("role", "region");
  container.setAttribute("aria-label", "Messages");

  const list = container.querySelector<HTMLElement>(".owner-view__list")!;
  const emptyMsg = container.querySelector<HTMLElement>(".owner-view__empty")!;
  const backBtn = container.querySelector<HTMLButtonElement>("#btn-owner-back")!;

  backBtn.addEventListener("click", callbacks.onBack);

  // Refresh on storage events from other tabs.
  window.addEventListener("storage", (e) => {
    if (e.key === "bella.messages") render();
  });

  function getMessages(): MessageRecord[] {
    try {
      const raw = localStorage.getItem("bella.messages");
      if (raw) return JSON.parse(raw) as MessageRecord[];
    } catch { /* ignore */ }
    return [];
  }

  function saveMessages(messages: MessageRecord[]): void {
    try {
      localStorage.setItem("bella.messages", JSON.stringify(messages));
    } catch (e) {
      if (e instanceof DOMException && e.name === "QuotaExceededError") {
        alert("Storage full — please delete some old messages.");
      }
    }
  }

  function render(): void {
    const messages = getMessages();
    list.innerHTML = "";

    if (messages.length === 0) {
      emptyMsg.hidden = false;
      return;
    }
    emptyMsg.hidden = true;

    for (const msg of messages) {
      const card = createMessageCard(msg, {
        onPlay(record) {
          playSummary(record);
        },
        onMarkHandled(id) {
          markHandled(id);
        },
        onDelete(id) {
          deleteMessage(id);
        },
      });
      list.appendChild(card);
    }
  }

  function playSummary(record: MessageRecord): void {
    const text = buildSummaryText(record);
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = "en-US";
      window.speechSynthesis.speak(utterance);
    } else {
      alert(text);
    }
  }

  function markHandled(id: string): void {
    const messages = getMessages();
    const idx = messages.findIndex((m) => m.id === id);
    if (idx === -1) return;
    messages[idx] = { ...messages[idx], handled: true };
    saveMessages(messages);
    render();
    callbacks.onMessagesChanged();
  }

  function deleteMessage(id: string): void {
    const messages = getMessages();
    const record = messages.find((m) => m.id === id);
    const name = record?.callerName ?? "this message";
    if (!confirm(`Delete message from ${name}?`)) return;
    const updated = messages.filter((m) => m.id !== id);
    saveMessages(updated);
    render();
    callbacks.onMessagesChanged();
  }

  return {
    show() {
      container.hidden = false;
      render();
    },
    hide() {
      container.hidden = true;
    },
  };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function buildHTML(): string {
  return /* html */ `
<div class="owner-view">
  <div class="owner-view__header">
    <h2 class="owner-view__title">Messages</h2>
    <button id="btn-owner-back" type="button" class="owner-view__back" aria-label="Back to answering machine">← Back</button>
  </div>
  <div class="owner-view__empty" hidden>No messages yet — calls will appear here.</div>
  <div class="owner-view__list" aria-live="polite" aria-label="Message list"></div>
</div>
`;
}

function buildSummaryText(record: MessageRecord): string {
  const parts: string[] = [];
  if (record.callerName && record.callerName !== "Unknown") {
    parts.push(`Call from ${record.callerName}.`);
  }
  if (record.phone) parts.push(`Number: ${record.phone}.`);
  if (record.reason) parts.push(record.reason);
  if (record.urgency === "urgent") parts.push("Marked urgent.");
  return parts.join(" ") || "No details recorded.";
}
