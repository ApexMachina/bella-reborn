/**
 * Twilio request signatures (HMAC-SHA1, base64), the same algorithm as
 * the official helper: URL plus POST params sorted by key.
 *
 * Twilio accepts the signature computed with or without the default port
 * (443 for https/wss, 80 for http/ws). Conversation Relay signs the exact
 * wss URL from the ConversationRelay noun, not the https upgrade URL.
 */

const encoder = new TextEncoder();

export async function twilioSignature(
  authToken: string,
  url: string,
  params: Record<string, string> = {}
): Promise<string> {
  let data = url;
  for (const key of Object.keys(params).sort()) {
    data += key + params[key];
  }
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(authToken),
    { name: "HMAC", hash: "SHA-1" },
    false,
    ["sign"]
  );
  const mac = await crypto.subtle.sign("HMAC", key, encoder.encode(data));
  return base64(new Uint8Array(mac));
}

export async function validateTwilioSignature(
  authToken: string | undefined,
  signature: string | null,
  url: string,
  params: Record<string, string> = {}
): Promise<boolean> {
  if (!authToken || !signature) return false;
  for (const candidate of portVariants(url)) {
    const expected = await twilioSignature(authToken, candidate, params);
    if (safeEqual(expected, signature)) return true;
  }
  return false;
}

function portVariants(url: string): string[] {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return [url];
  }
  const without = stripPort(parsed);
  const port = parsed.protocol === "https:" || parsed.protocol === "wss:" ? "443" : "80";
  const withPort = insertPort(without, port);
  return [...new Set([url, without, withPort])];
}

function stripPort(url: URL): string {
  const copy = new URL(url.href);
  copy.port = "";
  return copy.toString();
}

function insertPort(urlWithoutPort: string, port: string): string {
  const parsed = new URL(urlWithoutPort);
  const host = parsed.host;
  return urlWithoutPort.replace(host, `${parsed.hostname}:${port}`);
}

function safeEqual(a: string, b: string): boolean {
  const left = encoder.encode(a);
  const right = encoder.encode(b);
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i++) diff |= left[i]! ^ right[i]!;
  return diff === 0;
}

function base64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}
