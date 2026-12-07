import type { LLMProvider } from "./interface";
import type { ConversationTurn } from "../../../shared/types";

/**
 * Google Gemini provider.
 * Requires GEMINI_API_KEY in the Worker environment.
 * Uses the generateContent API with gemini-3.5-flash-lite (free tier).
 * Set LLM_PROVIDER=gemini to activate.
 */
export class GeminiProvider implements LLMProvider {
  private apiKey: string;
  private model: string;

  constructor(apiKey: string, model = "gemini-3.5-flash-lite") {
    this.apiKey = apiKey;
    this.model = model;
  }

  async complete(
    systemPrompt: string,
    history: ConversationTurn[],
    signal?: AbortSignal
  ): Promise<string> {
    // Gemini uses a contents array; system instruction is separate.
    const contents: { role: string; parts: { text: string }[] }[] = [];

    for (const turn of history) {
      contents.push({
        role: turn.role === "bella" ? "model" : "user",
        parts: [{ text: turn.text }],
      });
    }

    // Gemini requires at least one user turn.
    if (contents.length === 0 || contents[0].role !== "user") {
      contents.unshift({ role: "user", parts: [{ text: "Hello" }] });
    }

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${this.model}:generateContent`;

    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": this.apiKey },
      signal,
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: systemPrompt }],
        },
        contents,
        generationConfig: {
          temperature: 0.3,
          maxOutputTokens: 400,
          responseMimeType: "application/json",
        },
      }),
    });

    if (!response.ok) {
      const text = await response.text().catch(() => "");
      throw new Error(`Gemini error ${response.status}: ${text}`);
    }

    const data = (await response.json()) as {
      candidates: Array<{
        content: { parts: Array<{ text?: string; thought?: boolean }> };
      }>;
    };

    const parts = data.candidates?.[0]?.content?.parts ?? [];
    return parts.filter((p) => !p.thought && p.text).map((p) => p.text).join("");
  }
}
