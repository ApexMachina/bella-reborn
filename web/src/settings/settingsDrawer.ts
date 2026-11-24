/**
 * settingsDrawer — slide-out drawer for shop configuration.
 *
 * Form fields: name, hours, services (comma-separated), greeting, voice name.
 * Save writes to localStorage "bella.shop".
 * "Load this shop" buttons write a preset and close the drawer.
 */

import { SAMPLE_SHOPS } from "./sampleShops";
import type { ShopConfig } from "../../../shared/types";

const STORAGE_KEY = "bella.shop";

const DEFAULT_CONFIG: ShopConfig = {
  name: "My Shop",
  hours: "Mon–Fri 9 am–5 pm",
  services: [],
  greeting: "Thank you for calling!",
};

export function loadShopConfig(): ShopConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as ShopConfig;
      if (parsed.name && parsed.hours && Array.isArray(parsed.services)) {
        return parsed;
      }
    }
  } catch { /* ignore */ }
  return { ...DEFAULT_CONFIG };
}

export interface SettingsDrawer {
  open(): void;
  close(): void;
  readonly isOpen: boolean;
}

export function createSettingsDrawer(
  container: HTMLElement,
  onSaved?: (config: ShopConfig) => void
): SettingsDrawer {
  container.innerHTML = buildHTML();

  const drawer = container.querySelector<HTMLElement>(".settings-drawer")!;
  const closeBtn = container.querySelector<HTMLButtonElement>("#btn-settings-close")!;
  const saveBtn = container.querySelector<HTMLButtonElement>("#btn-settings-save")!;
  const cancelBtn = container.querySelector<HTMLButtonElement>("#btn-settings-cancel")!;

  const nameInput = container.querySelector<HTMLInputElement>("#settings-name")!;
  const hoursInput = container.querySelector<HTMLInputElement>("#settings-hours")!;
  const servicesInput = container.querySelector<HTMLInputElement>("#settings-services")!;
  const greetingInput = container.querySelector<HTMLInputElement>("#settings-greeting")!;
  const voiceInput = container.querySelector<HTMLInputElement>("#settings-voice")!;

  let _isOpen = false;

  function populateForm(config: ShopConfig): void {
    nameInput.value = config.name;
    hoursInput.value = config.hours;
    servicesInput.value = config.services.join(", ");
    greetingInput.value = config.greeting;
    voiceInput.value = config.voiceName ?? "";
  }

  function readForm(): ShopConfig {
    return {
      name: nameInput.value.trim() || DEFAULT_CONFIG.name,
      hours: hoursInput.value.trim() || DEFAULT_CONFIG.hours,
      services: servicesInput.value
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
      greeting: greetingInput.value.trim() || DEFAULT_CONFIG.greeting,
      voiceName: voiceInput.value.trim() || undefined,
    };
  }

  function open(): void {
    populateForm(loadShopConfig());
    drawer.classList.add("settings-drawer--open");
    drawer.removeAttribute("aria-hidden");
    closeBtn.focus();
    _isOpen = true;
  }

  function close(): void {
    drawer.classList.remove("settings-drawer--open");
    drawer.setAttribute("aria-hidden", "true");
    _isOpen = false;
  }

  closeBtn.addEventListener("click", close);
  cancelBtn.addEventListener("click", close);

  saveBtn.addEventListener("click", () => {
    const config = readForm();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
    onSaved?.(config);
    close();
  });

  // Preset "Load this shop" buttons
  const presetBtns = container.querySelectorAll<HTMLButtonElement>(".preset-btn");
  presetBtns.forEach((btn, i) => {
    btn.addEventListener("click", () => {
      const preset = SAMPLE_SHOPS[i];
      if (!preset) return;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(preset));
      onSaved?.(preset);
      close();
    });
  });

  // Close on Escape key.
  drawer.addEventListener("keydown", (e: KeyboardEvent) => {
    if (e.key === "Escape") close();
  });

  return {
    open,
    close,
    get isOpen() { return _isOpen; },
  };
}

// ---------------------------------------------------------------------------
// HTML template
// ---------------------------------------------------------------------------
function buildHTML(): string {
  const presets = SAMPLE_SHOPS.map(
    (s) => `<button class="preset-btn" type="button" aria-label="Load preset: ${esc(s.name)}">${esc(s.name)}</button>`
  ).join("\n");

  return /* html */ `
<div
  class="settings-drawer"
  role="dialog"
  aria-modal="true"
  aria-label="Shop settings"
  aria-hidden="true"
>
  <div class="settings-drawer__header">
    <h2 class="settings-drawer__title">Shop Settings</h2>
    <button id="btn-settings-close" class="settings-drawer__close" type="button" aria-label="Close settings">✕</button>
  </div>

  <label for="settings-name">Shop name</label>
  <input id="settings-name" type="text" autocomplete="organization" aria-required="true" placeholder="Ridgeline Auto Repair" />

  <label for="settings-hours">Hours</label>
  <input id="settings-hours" type="text" autocomplete="off" placeholder="Mon–Fri 8 am–5 pm" />

  <label for="settings-services">Services (comma-separated)</label>
  <input id="settings-services" type="text" autocomplete="off" placeholder="oil change, brakes, tires" />

  <label for="settings-greeting">Greeting</label>
  <input id="settings-greeting" type="text" autocomplete="off" placeholder="Thanks for calling!" />

  <label for="settings-voice">TTS voice name (optional)</label>
  <input id="settings-voice" type="text" autocomplete="off" placeholder="Samantha" />

  <div class="settings-drawer__actions">
    <button id="btn-settings-save" class="btn-save" type="button" aria-label="Save settings">Save</button>
    <button id="btn-settings-cancel" class="btn-cancel" type="button" aria-label="Cancel settings changes">Cancel</button>
  </div>

  <div class="settings-drawer__presets">
    <h3>Sample shops</h3>
    ${presets}
  </div>
</div>
`;
}

function esc(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
