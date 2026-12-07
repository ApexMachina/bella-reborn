import type { MessageRecord, ShopConfig } from "../../../shared/types";
import type { LLMProvider } from "../providers/interface";
import { MockProvider } from "../providers/mock";
import {
  createRelaySession,
  type RelayOutbound,
  type RelaySession,
} from "./session";

export interface SimEvent {
  direction: "in" | "out";
  type: string;
  text: string;
}

export interface SimCallResult {
  events: SimEvent[];
  outbound: RelayOutbound[];
  message: MessageRecord | null;
  session: RelaySession;
}

const DEFAULT_SHOP: ShopConfig = {
  name: "Ridgeline Auto Repair",
  hours: "Mon–Fri 8 am–5 pm",
  services: ["oil change", "brakes"],
  greeting: "Thanks for calling Ridgeline Auto Repair!",
};

/**
 * Local Conversation Relay stand-in. Feeds setup, prompt, and optional
 * interrupt through RelaySession with the mock provider. No Twilio account.
 */
export async function simulateRelayCall(options?: {
  provider?: LLMProvider;
  shop?: ShopConfig;
  prompts?: string[];
  /** After this many tokens of the first prompt, send an interrupt. */
  interruptAfterTokens?: number;
  interruptHeard?: string;
}): Promise<SimCallResult> {
  const events: SimEvent[] = [];
  const outbound: RelayOutbound[] = [];
  const prompts = options?.prompts ?? ["I need an oil change"];
  let interruptArmed = options?.interruptAfterTokens !== undefined;
  const interruptAt = options?.interruptAfterTokens ?? -1;
  const heard = options?.interruptHeard ?? "Thanks";

  const session = createRelaySession({
    provider: options?.provider ?? new MockProvider(),
    shop: options?.shop ?? DEFAULT_SHOP,
    send: (message) => {
      outbound.push(message);
      if (message.type === "text") {
        events.push({ direction: "out", type: "text", text: message.token });
      } else {
        events.push({ direction: "out", type: "end", text: message.handoffData });
      }
    },
    beforeToken: async (index) => {
      if (!interruptArmed || index !== interruptAt) return;
      interruptArmed = false;
      events.push({ direction: "in", type: "interrupt", text: heard });
      await session.handleMessage(
        JSON.stringify({
          type: "interrupt",
          utteranceUntilInterrupt: heard,
          durationUntilInterruptMs: 180,
        })
      );
    },
  });

  const setup = {
    type: "setup",
    sessionId: "VX00000000000000000000000000000000",
    callSid: "CA00000000000000000000000000000000",
    from: "+18005550100",
    to: "+18005550101",
    direction: "inbound",
  };
  events.push({ direction: "in", type: "setup", text: setup.callSid });
  await session.handleMessage(JSON.stringify(setup));

  for (const prompt of prompts) {
    events.push({ direction: "in", type: "prompt", text: prompt });
    await session.handleMessage(
      JSON.stringify({ type: "prompt", voicePrompt: prompt, lang: "en-US", last: true })
    );
    interruptArmed = false;
  }

  return { events, outbound, message: session.savedMessage, session };
}
