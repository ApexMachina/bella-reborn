/**
 * Cassette and LED animation helpers.
 * Uses CSS class toggling for most animations; requestAnimationFrame only where needed.
 */

export interface CassetteSpools {
  left: HTMLElement;
  right: HTMLElement;
}

/** Start the spool-spin animation (during a call). */
export function startSpoolSpin(spools: CassetteSpools): void {
  spools.left.classList.add("machine__spool--spinning");
  spools.right.classList.add("machine__spool--spinning");
  spools.left.classList.remove("machine__spool--rewind");
  spools.right.classList.remove("machine__spool--rewind");
}

/** Stop all spool animation. */
export function stopSpoolSpin(spools: CassetteSpools): void {
  spools.left.classList.remove("machine__spool--spinning", "machine__spool--rewind");
  spools.right.classList.remove("machine__spool--spinning", "machine__spool--rewind");
}

/**
 * Trigger a 2-second rewind animation, then stop.
 * Returns a promise that resolves when the rewind finishes.
 */
export function triggerRewind(spools: CassetteSpools): Promise<void> {
  return new Promise((resolve) => {
    spools.left.classList.remove("machine__spool--spinning");
    spools.right.classList.remove("machine__spool--spinning");
    spools.left.classList.add("machine__spool--rewind");
    spools.right.classList.add("machine__spool--rewind");

    setTimeout(() => {
      stopSpoolSpin(spools);
      resolve();
    }, 2000);
  });
}

/** Start the red LED blinking. */
export function startLedBlink(led: HTMLElement): void {
  led.classList.add("machine__led--blink");
}

/** Stop the red LED blinking and turn it off. */
export function stopLedBlink(led: HTMLElement): void {
  led.classList.remove("machine__led--blink");
}
