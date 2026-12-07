import type { ProviderEnv } from "./providers/select";

/** Structural slice of a Durable Object namespace. The runtime supplies the real one. */
export interface ObjectNamespace {
  idFromName(name: string): { toString(): string };
  get(id: { toString(): string }): { fetch(request: Request): Promise<Response> };
}

/**
 * Worker bindings. Secrets stay in .dev.vars or Worker secrets, never in
 * wrangler.toml. See worker/.dev.vars.example.
 */
export interface Env extends ProviderEnv {
  TWILIO_AUTH_TOKEN?: string;
  /** Public https origin Twilio uses, without a trailing slash. */
  PUBLIC_BASE_URL?: string;
  BELLA_SHOP_NAME?: string;
  BELLA_SHOP_HOURS?: string;
  /** Comma-separated services. */
  BELLA_SHOP_SERVICES?: string;
  BELLA_SHOP_GREETING?: string;
  RELAY_ROOM?: ObjectNamespace;
  RELAY_INBOX?: ObjectNamespace;
}
