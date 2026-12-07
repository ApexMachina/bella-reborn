/**
 * Cloudflare Worker — Bella Reborn API
 *
 * Routes:
 *   OPTIONS *            → CORS pre-flight (200)
 *   POST   /api/turn          → handleTurn
 *   POST   /api/voice         → Conversation Relay TwiML
 *   GET    /api/voice/relay/* → WebSocket upgrade, forwarded to RelayRoom
 *   GET    /owner             → phone-call message cards
 *   GET    /api/messages      → those cards as JSON
 *   GET    /, /assets/*       → embedded frontend (static.generated.ts)
 *   *                         → 404
 *
 * Provider selection (LLM_PROVIDER env var):
 *   "openai"    → OpenAIProvider    (requires OPENAI_API_KEY)
 *   "anthropic" → AnthropicProvider (requires ANTHROPIC_API_KEY)
 *   "gemini"    → GeminiProvider    (requires GEMINI_API_KEY)
 *   "mock"      → MockProvider      (default; no key required)
 */

import { handleTurn } from "./turn";
import type { LLMProvider } from "./providers/interface";
import { selectProvider } from "./providers/select";
import { STATIC_FILES } from "./static.generated";
import type { Env } from "./env";
import { authorizeRelay, handleVoiceWebhook, relaySessionId } from "./relay/voice";
import { RelayRoom } from "./relay/room";
import { RelayInbox } from "./relay/inboxObject";

export { RelayRoom, RelayInbox };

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

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    // Handle CORS pre-flight for all routes.
    if (request.method === "OPTIONS") {
      return corsPreFlight();
    }

    if (url.pathname === "/api/voice") {
      return handleVoiceWebhook(request, env);
    }

    if (url.pathname.startsWith("/api/voice/relay/")) {
      return handleRelay(request, env);
    }

    if (url.pathname === "/owner" || url.pathname === "/api/messages") {
      return handleInbox(request, env);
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

async function handleRelay(request: Request, env: Env): Promise<Response> {
  const denied = await authorizeRelay(request, env);
  if (denied) return denied;
  const upgrade = request.headers.get("Upgrade");
  if (!upgrade || upgrade.toLowerCase() !== "websocket") {
    return new Response("Expected WebSocket", { status: 426 });
  }
  if (!env.RELAY_ROOM) {
    return new Response("RELAY_ROOM binding is not configured", { status: 503 });
  }
  const sessionId = relaySessionId(new URL(request.url).pathname);
  if (!sessionId) return notFound();
  try {
    selectProvider(env);
  } catch (e) {
    return new Response(JSON.stringify({ error: "provider_error", detail: (e as Error).message }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
  const stub = env.RELAY_ROOM.get(env.RELAY_ROOM.idFromName(sessionId));
  return stub.fetch(request);
}

function handleInbox(request: Request, env: Env): Promise<Response> | Response {
  if (!env.RELAY_INBOX) {
    return new Response("RELAY_INBOX binding is not configured", { status: 503 });
  }
  if (request.method !== "GET") {
    return new Response("Method not allowed", { status: 405 });
  }
  const stub = env.RELAY_INBOX.get(env.RELAY_INBOX.idFromName("owner"));
  return stub.fetch(request);
}
