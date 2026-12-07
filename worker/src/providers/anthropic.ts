import type { LLMProvider } from "./interface";
import type { ConversationTurn } from "../../../shared/types";

/**
 * Anthropic Claude provider.
 * Requires ANTHROPIC_API_KEY in the Worker environment.
 */
export class AnthropicProvider implements LLMProvider {
  private apiKey: string;
  private model: string;

  constructor(apiKey: string, model = "claude-3-haiku-20240307") {
    this.apiKey = apiKey;
    this.model = model;
  }

  async complete(
    systemPrompt: string,
    history: ConversationTurn[],
    signal?: AbortSignal
  ): Promise<string> {
    const messages: { role: string; content: string }[] = [];

    for (const turn of history) {
      messages.push({
        role: turn.role === "bella" ? "assistant" : "user",
        content: turn.text,
      });
    }

    // Claude requires the conversation to start with a user turn.
    if (messages.length === 0 || messages[0].role !== "user") {
      messages.unshift({ role: "user", content: "Hello" });
    }

    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": this.apiKey,
        "anthropic-version": "2023-06-01",
      },
      signal,
      body: JSON.stringify({
        model: this.model,
        system: systemPrompt,
        messages,
        max_tokens: 400,
      }),
    });

    if (!response.ok) {
      const text = await response.text().catch(() => "");
      throw new Error(`Anthropic error ${response.status}: ${text}`);
    }

    const data = (await response.json()) as {
      content: Array<{ type: string; text: string }>;
    };

    return data.content.find((c) => c.type === "text")?.text ?? "";
  }
}
