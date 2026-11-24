/**
 * speechSynthesis wrapper.
 *
 * Safari notes:
 *  - getVoices() returns [] synchronously on first call; voices arrive via
 *    voiceschanged. We wait up to 500 ms for voices before falling back to
 *    the browser default.
 *  - iOS Safari has a bug where speechSynthesis pauses after ~15 s of audio.
 *    We work around it by calling resume() on a 10 s interval while speaking.
 *
 * Usage:
 *   const tts = createSpeechOut();
 *   await tts.speak("Hello, thanks for calling!");
 */

export const ttsAvailable: boolean =
  typeof window !== "undefined" && "speechSynthesis" in window;

export interface SpeechOut {
  speak(text: string, voiceName?: string): Promise<void>;
}

export function createSpeechOut(): SpeechOut {
  if (!ttsAvailable) {
    return {
      speak(_text, _voiceName) {
        // No TTS available; captions are shown instead.
        return Promise.resolve();
      },
    };
  }

  /**
   * Wait up to `ms` milliseconds for speechSynthesis.getVoices() to return
   * a non-empty list (needed on iOS Safari where voices load asynchronously).
   */
  function waitForVoices(ms: number): Promise<SpeechSynthesisVoice[]> {
    return new Promise<SpeechSynthesisVoice[]>((resolve) => {
      const voices = window.speechSynthesis.getVoices();
      if (voices.length > 0) {
        resolve(voices);
        return;
      }
      let resolved = false;
      const timeout = setTimeout(() => {
        if (!resolved) {
          resolved = true;
          resolve(window.speechSynthesis.getVoices());
        }
      }, ms);

      window.speechSynthesis.addEventListener("voiceschanged", () => {
        if (!resolved) {
          resolved = true;
          clearTimeout(timeout);
          resolve(window.speechSynthesis.getVoices());
        }
      }, { once: true });
    });
  }

  return {
    async speak(text: string, voiceName?: string): Promise<void> {
      // Cancel any in-progress speech.
      window.speechSynthesis.cancel();

      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = "en-US";
      utterance.rate = 0.95;

      if (voiceName) {
        const voices = await waitForVoices(500);
        const match = voices.find((v) => v.name === voiceName);
        if (match) utterance.voice = match;
      }

      return new Promise<void>((resolve, reject) => {
        // iOS Safari bug: speechSynthesis pauses after ~15 s.
        // Calling resume() periodically keeps it alive.
        const keepAlive = setInterval(() => {
          if (window.speechSynthesis.speaking) {
            window.speechSynthesis.pause();
            window.speechSynthesis.resume();
          }
        }, 10_000);

        utterance.onend = () => {
          clearInterval(keepAlive);
          resolve();
        };

        utterance.onerror = (e) => {
          clearInterval(keepAlive);
          // 'interrupted' is thrown when cancel() is called deliberately — not a real error.
          if (e.error === "interrupted" || e.error === "canceled") {
            resolve();
          } else {
            reject(new Error(`SpeechSynthesis error: ${e.error}`));
          }
        };

        window.speechSynthesis.speak(utterance);
      });
    },
  };
}
