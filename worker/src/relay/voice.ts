import { buildSpokenGreeting } from "../../../shared/greeting";
import type { ShopConfig } from "../../../shared/types";
import type { Env } from "../env";
import { validateTwilioSignature } from "./signature";

const VOICE_PATH = "/api/voice";

export function shopFromEnv(env: Env): ShopConfig {
  const services = (env.BELLA_SHOP_SERVICES ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  return {
    name: env.BELLA_SHOP_NAME?.trim() || "the shop",
    hours: env.BELLA_SHOP_HOURS?.trim() || "during business hours",
    services,
    greeting: env.BELLA_SHOP_GREETING?.trim() || "Thank you for calling!",
  };
}

export function publicOrigin(request: Request, env: Env): string {
  if (env.PUBLIC_BASE_URL?.trim()) return env.PUBLIC_BASE_URL.trim().replace(/\/$/, "");
  const url = new URL(request.url);
  return `${url.protocol}//${url.host}`;
}

export function voiceWebhookUrl(request: Request, env: Env): string {
  const url = new URL(request.url);
  return `${publicOrigin(request, env)}${VOICE_PATH}${url.search}`;
}

export function relaySocketUrl(request: Request, env: Env, sessionId: string): string {
  const origin = new URL(publicOrigin(request, env));
  origin.protocol = origin.protocol === "https:" ? "wss:" : "ws:";
  origin.pathname = `/api/voice/relay/${sessionId}`;
  origin.search = "";
  origin.hash = "";
  return origin.toString();
}

export function buildConversationRelayTwiml(socketUrl: string, greeting: string): string {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    "<Response>",
    "  <Connect>",
    "    <ConversationRelay",
    `      url="${xmlEscape(socketUrl)}"`,
    `      welcomeGreeting="${xmlEscape(greeting)}"`,
    '      language="en-US"',
    '      interruptible="any"',
    '      dtmfDetection="true"',
    "    />",
    "  </Connect>",
    "</Response>",
  ].join("\n");
}

export function relaySessionId(pathname: string): string | null {
  const match = pathname.match(/^\/api\/voice\/relay\/([0-9a-f-]{36})$/i);
  return match ? match[1]! : null;
}

/** POST /api/voice. Returns TwiML or a 403 when the signature does not match. */
export async function handleVoiceWebhook(request: Request, env: Env): Promise<Response> {
  if (request.method !== "POST") {
    return new Response("Method not allowed", { status: 405 });
  }
  const params = parseForm(await request.text());
  const ok = await validateTwilioSignature(
    env.TWILIO_AUTH_TOKEN,
    request.headers.get("X-Twilio-Signature"),
    voiceWebhookUrl(request, env),
    params
  );
  if (!ok) return forbidden();

  const sessionId = crypto.randomUUID();
  const xml = buildConversationRelayTwiml(
    relaySocketUrl(request, env, sessionId),
    buildSpokenGreeting(shopFromEnv(env))
  );
  return new Response(xml, {
    status: 200,
    headers: { "Content-Type": "text/xml; charset=utf-8" },
  });
}

/** Authorize the WebSocket upgrade. Null means the signature matches. */
export async function authorizeRelay(request: Request, env: Env): Promise<Response | null> {
  const sessionId = relaySessionId(new URL(request.url).pathname);
  if (!sessionId) {
    return new Response(JSON.stringify({ error: "not_found" }), {
      status: 404,
      headers: { "Content-Type": "application/json" },
    });
  }
  const ok = await validateTwilioSignature(
    env.TWILIO_AUTH_TOKEN,
    request.headers.get("X-Twilio-Signature"),
    relaySocketUrl(request, env, sessionId),
    {}
  );
  if (!ok) return forbidden();
  return null;
}

function forbidden(): Response {
  return new Response("Twilio signature validation failed", {
    status: 403,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}

export function parseForm(body: string): Record<string, string> {
  const params: Record<string, string> = {};
  for (const [key, value] of new URLSearchParams(body)) {
    params[key] = value;
  }
  return params;
}

function xmlEscape(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}
