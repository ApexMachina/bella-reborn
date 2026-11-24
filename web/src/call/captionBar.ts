/**
 * Live caption bar — shows the most recent utterance from Bella or the caller.
 * Hides itself when no call is active.
 */

export interface CaptionBar {
  show(role: "bella" | "caller", text: string): void;
  clear(): void;
  hide(): void;
}

export function createCaptionBar(container: HTMLElement): CaptionBar {
  const bar = document.createElement("div");
  bar.id = "caption-bar";
  bar.setAttribute("role", "status");
  bar.setAttribute("aria-live", "polite");
  bar.setAttribute("aria-atomic", "true");
  bar.className = "caption-bar caption-bar--hidden";

  container.appendChild(bar);

  return {
    show(role, text) {
      bar.className = `caption-bar caption-bar--${role}`;
      bar.textContent = role === "bella" ? `Bella: ${text}` : `Caller: ${text}`;
    },
    clear() {
      bar.textContent = "";
    },
    hide() {
      bar.className = "caption-bar caption-bar--hidden";
      bar.textContent = "";
    },
  };
}
