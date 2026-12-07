import type { ConversationTurn } from "../../../shared/types";

/**
 * Common interface for all LLM providers.
 * The Worker selects the active provider via the LLM_PROVIDER env var.
 */
export interface LLMProvider {
  /**
   * Send a system prompt and conversation history to the model.
   * Returns the raw text completion (expected to be JSON).
   */
  complete(
    systemPrompt: string,
    history: ConversationTurn[],
    signal?: AbortSignal
  ): Promise<string>;
}
