/**
 * Bella — Answering Machine Reborn
 * Entry point: wires all subsystems together.
 *
 * When VITE_WORKER_URL is set at build time, turns are sent to the Cloudflare
 * Worker. When it is not set (local dev or GitHub Pages demo), a browser-side
 * mock runs the scripted conversation locally — no network call needed.
 */

import "./styles/tokens.css";
import "./styles/machine.css";
import "./styles/owner.css";
import "./styles/settings.css";

import { createMachineUI } from "./machine/MachineUI";
import { createCallController } from "./call/callController";
import { createCaptionBar } from "./call/captionBar";
import { createOwnerView } from "./owner/ownerView";
import { createSettingsDrawer, loadShopConfig } from "./settings/settingsDrawer";
import { mockPostTurn } from "./call/mockClient";
import type { PostTurnFn } from "./call/callController";

// ---------------------------------------------------------------------------
// Decide which post-turn function to use.
//
// VITE_WORKER_URL is injected at build time by Vite (from .env or env var).
// If it is absent or empty, we use the browser mock so the app works with
// zero backend — perfect for GitHub Pages judging.
// ---------------------------------------------------------------------------
const workerUrl: string | undefined = import.meta.env.VITE_WORKER_URL as string | undefined;

const postTurnFn: PostTurnFn | undefined = workerUrl
  ? undefined // let callController use the real postTurn() with workerUrl
  : (async (req) => mockPostTurn(req)); // browser mock, no network

if (!workerUrl) {
  console.info("[Bella] No VITE_WORKER_URL set — using browser mock provider.");
}

// ---------------------------------------------------------------------------
// Bootstrap
// ---------------------------------------------------------------------------
const appEl = document.getElementById("app")!;
const machineShell = document.getElementById("machine-shell")!;
const ownerViewEl = document.getElementById("owner-view")!;
const settingsEl = document.getElementById("settings-drawer")!;

// Remove hidden from containers so CSS controls visibility.
ownerViewEl.removeAttribute("hidden");
settingsEl.removeAttribute("hidden");

// Hide owner and settings initially via CSS class.
ownerViewEl.style.display = "none";
settingsEl.style.display = "none";

// -------------------------------------------------------------------------
// Settings drawer
// -------------------------------------------------------------------------
const settingsDrawer = createSettingsDrawer(settingsEl);

// Hide the drawer host again after it closes so it stops catching clicks.
const drawerPanel = settingsEl.querySelector<HTMLElement>(".settings-drawer");
if (drawerPanel) {
  new MutationObserver(() => {
    if (!drawerPanel.classList.contains("settings-drawer--open")) {
      setTimeout(() => {
        if (!settingsDrawer.isOpen) settingsEl.style.display = "none";
      }, 300);
    }
  }).observe(drawerPanel, { attributes: true, attributeFilter: ["class"] });
}

// -------------------------------------------------------------------------
// Owner view
// -------------------------------------------------------------------------
const ownerView = createOwnerView(ownerViewEl, {
  onBack() {
    ownerViewEl.style.display = "none";
    machineShell.style.display = "";
    machineUI.refresh();
  },
  onMessagesChanged() {
    machineUI.refresh();
  },
});

// -------------------------------------------------------------------------
// Machine UI
// -------------------------------------------------------------------------
const machineUI = createMachineUI(machineShell, {
  onCall() {
    controller.start();
  },
  onHangup() {
    controller.hangUp();
  },
  onOwnerView() {
    machineShell.style.display = "none";
    ownerViewEl.style.display = "";
    ownerView.show();
  },
  onSettings() {
    // The drawer's host starts as display:none; show it before opening.
    settingsEl.style.display = "";
    requestAnimationFrame(() => settingsDrawer.open());
  },
});

// -------------------------------------------------------------------------
// Caption bar
// -------------------------------------------------------------------------
const captionBar = createCaptionBar(machineUI.elements.captionContainer);

// -------------------------------------------------------------------------
// Call controller
// -------------------------------------------------------------------------
const controller = createCallController({
  captionBar,
  speechContainer: machineUI.elements.speechContainer,
  workerUrl: workerUrl ?? "/api/turn",
  postTurnFn,
  getShopConfig: () => loadShopConfig(),

  onStateChange(state) {
    const isActive = state !== "idle" && state !== "ended";
    machineUI.setCallActive(isActive);

    switch (state) {
      case "ringing":
      case "greeting":
      case "listening":
      case "thinking":
      case "speaking":
      case "confirming":
        machineUI.startSpin();
        break;

      case "ended":
        // Trigger the rewind animation then refresh counter/LED.
        machineUI.rewind().then(() => {
          machineUI.refresh();
        });
        break;

      case "idle":
        machineUI.stopSpin();
        machineUI.refresh();
        break;
    }
  },
});

// -------------------------------------------------------------------------
// Keyboard shortcut: Enter to call when machine is focused and idle,
// Escape to hang up.
// -------------------------------------------------------------------------
document.addEventListener("keydown", (e: KeyboardEvent) => {
  // Don't intercept inside inputs / textareas / selects.
  const tag = (e.target as HTMLElement).tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

  if (e.key === "Enter" && controller.state === "idle") {
    controller.start();
  }
  if (e.key === "Escape" && controller.state !== "idle" && controller.state !== "ended") {
    controller.hangUp();
  }
});

console.info("[Bella] Answering machine initialised.");
