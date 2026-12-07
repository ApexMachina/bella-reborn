import { describe, expect, it } from "vitest";
import { twilioSignature, validateTwilioSignature } from "../worker/src/relay/signature";
import {
  authorizeRelay,
  buildConversationRelayTwiml,
  handleVoiceWebhook,
  shopFromEnv,
} from "../worker/src/relay/voice";
import type { Env } from "../worker/src/env";

const TOKEN = "test-auth-token";

/** Independent copy of the HMAC steps, not a call into twilioSignature. */
async function referenceSignature(url: string, params: Record<string, string> = {}): Promise<string> {
  let data = url;
  for (const key of Object.keys(params).sort()) data += key + params[key];
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(TOKEN),
    { name: "HMAC", hash: "SHA-1" },
    false,
    ["sign"]
  );
  const mac = await crypto.subtle.sign("HMAC", cryptoKey, new TextEncoder().encode(data));
  let binary = "";
  for (const byte of new Uint8Array(mac)) binary += String.fromCharCode(byte);
  return btoa(binary);
}

describe("Twilio signature", () => {
  it("matches an independent HMAC-SHA1 of the URL and sorted params", async () => {
    const url = "https://bella.example/api/voice";
    const params = { CallSid: "CA00000000000000000000000000000000", Digits: "5" };
    expect(await twilioSignature(TOKEN, url, params)).toBe(await referenceSignature(url, params));
  });

  it("accepts the signature with or without the default port", async () => {
    const url = "https://bella.example/api/voice";
    const withPort = "https://bella.example:443/api/voice";
    const signature = await referenceSignature(withPort);
    expect(await validateTwilioSignature(TOKEN, signature, url)).toBe(true);
    expect(await validateTwilioSignature(TOKEN, await referenceSignature(url), withPort)).toBe(true);
  });

  it("rejects a missing token, a missing signature, and a tampered param", async () => {
    const url = "https://bella.example/api/voice";
    const params = { CallSid: "CA00000000000000000000000000000000" };
    const signature = await referenceSignature(url, params);
    expect(await validateTwilioSignature(undefined, signature, url, params)).toBe(false);
    expect(await validateTwilioSignature(TOKEN, null, url, params)).toBe(false);
    expect(await validateTwilioSignature(TOKEN, signature, url, { CallSid: "CA999" })).toBe(false);
    expect(await validateTwilioSignature("other-token", signature, url, params)).toBe(false);
  });
});

describe("voice webhook", () => {
  const publicVoice = "https://bella.example/api/voice";
  const env: Env = {
    TWILIO_AUTH_TOKEN: TOKEN,
    PUBLIC_BASE_URL: "https://bella.example",
    BELLA_SHOP_NAME: "Tom & Jerry's <shop>",
    BELLA_SHOP_GREETING: "Thanks & hello",
    LLM_PROVIDER: "mock",
  };

  async function signedRequest(
    params: Record<string, string>,
    signature?: string
  ): Promise<Request> {
    return new Request("http://internal/api/voice", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "X-Twilio-Signature": signature ?? (await referenceSignature(publicVoice, params)),
      },
      body: new URLSearchParams(params),
    });
  }

  it("returns Conversation Relay TwiML when the public URL signature matches", async () => {
    const response = await handleVoiceWebhook(
      await signedRequest({ CallSid: "CA00000000000000000000000000000000", From: "+18005550100" }),
      env
    );
    expect(response.status).toBe(200);
    const xml = await response.text();
    expect(xml).toContain("<ConversationRelay");
    expect(xml).toMatch(/url="wss:\/\/bella\.example\/api\/voice\/relay\/[0-9a-f-]{36}"/);
    expect(xml).toContain("Thanks &amp; hello");
    expect(xml).toContain("Tom &amp; Jerry&apos;s &lt;shop&gt;");
    expect(xml).not.toContain("<shop>");
    expect(xml).toContain('dtmfDetection="true"');
  });

  it("rejects a bad signature and a missing token", async () => {
    const bad = await handleVoiceWebhook(await signedRequest({}, "not-a-signature"), env);
    expect(bad.status).toBe(403);
    const unsigned = await handleVoiceWebhook(await signedRequest({}), { ...env, TWILIO_AUTH_TOKEN: undefined });
    expect(unsigned.status).toBe(403);
    const get = await handleVoiceWebhook(new Request(publicVoice, { method: "GET" }), env);
    expect(get.status).toBe(405);
  });

  it("authorizes the WebSocket upgrade against the wss URL", async () => {
    const id = "11111111-1111-4111-8111-111111111111";
    const socketUrl = `wss://bella.example/api/voice/relay/${id}`;
    const request = new Request(`http://internal/api/voice/relay/${id}`, {
      headers: {
        Upgrade: "websocket",
        "X-Twilio-Signature": await referenceSignature(socketUrl),
      },
    });
    expect(await authorizeRelay(request, env)).toBeNull();

    const forged = new Request(request.url, {
      headers: { Upgrade: "websocket", "X-Twilio-Signature": "nope" },
    });
    const denied = await authorizeRelay(forged, env);
    expect(denied?.status).toBe(403);
  });
});

describe("TwiML greeting", () => {
  it("uses the same spoken greeting as the shop config", () => {
    const shop = shopFromEnv({
      BELLA_SHOP_NAME: "Ridgeline Auto Repair",
      BELLA_SHOP_GREETING: "Thanks for calling Ridgeline Auto Repair!",
    });
    const xml = buildConversationRelayTwiml("wss://bella.example/api/voice/relay/abc", `${shop.greeting} I'm Bella, the AI receptionist for ${shop.name}. How can I help you today?`);
    expect(xml).toContain("I&apos;m Bella, the AI receptionist for Ridgeline Auto Repair.");
  });
});
