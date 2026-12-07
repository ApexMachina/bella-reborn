import type { Env } from "../env";
import { selectProvider } from "../providers/select";
import { shopFromEnv } from "./voice";
import { createRelaySession, type RelaySession, type RelaySnapshot } from "./session";
import type { MessageRecord } from "../../../shared/types";

/**
 * One hibernating Durable Object per call.
 *
 * acceptWebSocket (not ws.accept) is what lets the object sleep between
 * turns while Twilio's socket stays up. In-memory state is discarded on
 * hibernation, so the snapshot is written to storage after each message.
 *
 * Do not wrap the LLM fetch in blockConcurrencyWhile: awaiting fetch opens
 * the input gate, which is how an interrupt message can abort the call.
 * Do not schedule setTimeout here; that blocks hibernation.
 */
export class RelayRoom {
  private session: RelaySession | null = null;

  constructor(
    private readonly ctx: DurableObjectState,
    private readonly env: Env
  ) {}

  async fetch(request: Request): Promise<Response> {
    const upgrade = request.headers.get("Upgrade");
    if (!upgrade || upgrade.toLowerCase() !== "websocket") {
      return new Response("Expected WebSocket", { status: 426 });
    }
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    const text = typeof message === "string" ? message : new TextDecoder().decode(message);
    const session = await this.ensure();
    session.bindSend((outbound) => {
      try {
        ws.send(JSON.stringify(outbound));
      } catch {
        /* The socket can close between tokens. */
      }
    });
    await session.handleMessage(text);
    if (session.savedMessage) await this.publish(session.savedMessage);
    await this.ctx.storage.put("relay", session.snapshot());
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    void ws;
    const session = await this.ensure();
    session.close();
    if (session.savedMessage) await this.publish(session.savedMessage);
    await this.ctx.storage.put("relay", session.snapshot());
  }

  private async ensure(): Promise<RelaySession> {
    if (this.session) return this.session;
    const saved = await this.ctx.storage.get<RelaySnapshot>("relay");
    this.session = createRelaySession({
      provider: selectProvider(this.env),
      shop: shopFromEnv(this.env),
      send: () => undefined,
      snapshot: saved ?? undefined,
    });
    return this.session;
  }

  private async publish(record: MessageRecord): Promise<void> {
    const inbox = this.env.RELAY_INBOX;
    if (!inbox) return;
    const stub = inbox.get(inbox.idFromName("owner"));
    await stub.fetch(
      new Request("https://inbox.internal/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(record),
      })
    );
  }
}
