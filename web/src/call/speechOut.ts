/**
 * speechSynthesis wrapper.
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
        // No TTS; captions are shown instead.
        return Promise.resolve();
      },
    };
  }

  return {
    speak(text: string, voiceName?: string): Promise<void> {
      return new Promise<void>((resolve, reject) => {
        // Cancel any in-progress speech.
        window.speechSynthesis.cancel();

        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = "en-US";
        utterance.rate = 0.95;

        if (voiceName) {
          const voices = window.speechSynthesis.getVoices();
          const match = voices.find((v) => v.name === voiceName);
          if (match) utterance.voice = match;
        }

        utterance.onend = () => resolve();
        utterance.onerror = (e) => {
          // 'interrupted' is thrown when cancel() is called deliberately — not a real error.
          if (e.error === "interrupted") {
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
