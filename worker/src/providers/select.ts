import type { LLMProvider } from "./interface";
import { MockProvider } from "./mock";
import { OpenAIProvider } from "./openai";
import { AnthropicProvider } from "./anthropic";
import { GeminiProvider } from "./gemini";

export interface ProviderEnv {
  LLM_PROVIDER?: string;
  OPENAI_API_KEY?: string;
  ANTHROPIC_API_KEY?: string;
  GEMINI_API_KEY?: string;
}

/** Pick the LLM from LLM_PROVIDER. Unset or unknown names use the mock. */
export function selectProvider(env: ProviderEnv): LLMProvider {
  const name = (env.LLM_PROVIDER ?? "mock").toLowerCase();

  switch (name) {
    case "openai": {
      const key = env.OPENAI_API_KEY;
      if (!key) throw new Error("OPENAI_API_KEY is not set");
      return new OpenAIProvider(key);
    }
    case "anthropic": {
      const key = env.ANTHROPIC_API_KEY;
      if (!key) throw new Error("ANTHROPIC_API_KEY is not set");
      return new AnthropicProvider(key);
    }
    case "gemini": {
      const key = env.GEMINI_API_KEY;
      if (!key) throw new Error("GEMINI_API_KEY is not set");
      return new GeminiProvider(key);
    }
    case "mock":
    default:
      return new MockProvider();
  }
}
