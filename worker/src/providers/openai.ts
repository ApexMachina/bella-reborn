import type { LLMProvider } from "./interface";
import type { ConversationTurn } from "../../../shared/types";

/**
 * OpenAI provider — uses the chat completions API.
 * Requires OPENAI_API_KEY in the Worker environment.
 */
export class OpenAIProvider implements LLMProvider {
  private apiKey: string;
  private model: string;

  constructor(apiKey: string, model = "gpt-4o-mini") {
    this.apiKey = apiKey;
    this.model = model;
  }

  async complete(
    systemPrompt: string,
    history: ConversationTurn[],
    signal?: AbortSignal
  ): Promise<string> {
    const messages: { role: string; content: string }[] = [
      { role: "system", content: systemPrompt },
    ];

    for (const turn of history) {
      messages.push({
        role: turn.role === "bella" ? "assistant" : "user",
        content: turn.text,
      });
    }

    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.apiKey}`,
      },
      signal,
      body: JSON.stringify({
        model: this.model,
        messages,
        temperature: 0.3,
        max_tokens: 400,
        response_format: { type: "json_object" },
      }),
    });

    if (!response.ok) {
      const text = await response.text().catch(() => "");
      throw new Error(`OpenAI error ${response.status}: ${text}`);
    }

    const data = (await response.json()) as {
      choices: Array<{ message: { content: string } }>;
    };

    return data.choices[0]?.message?.content ?? "";
  }
}
