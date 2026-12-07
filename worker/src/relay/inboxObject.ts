import type { MessageRecord } from "../../../shared/types";
import { handleInboxRequest } from "./inbox";

/**
 * One inbox for every phone call. SQLite storage survives hibernation.
 * The public Worker only forwards GETs; the call room posts the card.
 */
export class RelayInbox {
  constructor(private readonly ctx: DurableObjectState) {}

  async fetch(request: Request): Promise<Response> {
    return handleInboxRequest(request, {
      list: () => this.list(),
      add: (record) => this.add(record),
    });
  }

  private async list(): Promise<MessageRecord[]> {
    const stored = await this.ctx.storage.get<MessageRecord[]>("messages");
    return stored ?? [];
  }

  private async add(record: MessageRecord): Promise<void> {
    const messages = await this.list();
    const next = messages.filter((item) => item.id !== record.id);
    next.unshift(record);
    await this.ctx.storage.put("messages", next);
  }
}
