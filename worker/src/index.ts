/**
 * Cloudflare Worker — Bella Reborn API
 *
 * Routes:
 *   OPTIONS *            → CORS pre-flight (200)
 *   POST   /api/turn     → handleTurn
 *   GET    /, /assets/*  → embedded frontend (static.generated.ts)
 *   *                    → 404
 *
 * Provider selection (LLM_PROVIDER env var):
 *   "openai"    → OpenAIProvider    (requires OPENAI_API_KEY)
 *   "anthropic" → AnthropicProvider (requires ANTHROPIC_API_KEY)
 *   "gemini"    → GeminiProvider    (requires GEMINI_API_KEY)
 *   "mock"      → MockProvider      (default; no key required)
 */

import { handleTurn } from "./turn";
import type { LLMProvider } from "./providers/interface";
import { MockProvider } from "./providers/mock";
import { OpenAIProvider } from "./providers/openai";
import { AnthropicProvider } from "./providers/anthropic";
import { GeminiProvider } from "./providers/gemini";
import { STATIC_FILES } from "./static.generated";

// Cloudflare Worker environment bindings.
interface Env {
  LLM_PROVIDER?: string;
  OPENAI_API_KEY?: string;
  ANTHROPIC_API_KEY?: string;
  GEMINI_API_KEY?: string;
}

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Max-Age": "86400",
};

function corsPreFlight(): Response {
  return new Response(null, { status: 200, headers: CORS_HEADERS });
}

function notFound(): Response {
  return new Response(JSON.stringify({ error: "not_found" }), {
    status: 404,
    headers: { "Content-Type": "application/json", ...CORS_HEADERS },
  });
}

function selectProvider(env: Env): LLMProvider {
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

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    // Handle CORS pre-flight for all routes.
    if (request.method === "OPTIONS") {
      return corsPreFlight();
    }

    // POST /api/turn
    if (request.method === "POST" && url.pathname === "/api/turn") {
      let provider: LLMProvider;
      try {
        provider = selectProvider(env);
      } catch (e) {
        return new Response(
          JSON.stringify({ error: "provider_error", detail: (e as Error).message }),
          {
            status: 500,
            headers: { "Content-Type": "application/json", ...CORS_HEADERS },
          }
        );
      }
      return handleTurn(request, provider);
    }

    // GET → embedded frontend (built by `npm run build:worker`).
    if (request.method === "GET" || request.method === "HEAD") {
      const path = url.pathname === "/" ? "/index.html" : url.pathname;
      const file = STATIC_FILES[path];
      if (file) {
        const [body, type] = file;
        const cache = path.startsWith("/assets/")
          ? "public, max-age=31536000, immutable"
          : "no-cache";
        return new Response(request.method === "HEAD" ? null : body, {
          headers: { "Content-Type": type, "Cache-Control": cache },
        });
      }
    }

    return notFound();
  },
};
