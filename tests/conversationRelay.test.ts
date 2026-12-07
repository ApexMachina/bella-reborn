import { describe, expect, it } from "vitest";
import type { ConversationTurn } from "../shared/types";
import type { LLMProvider } from "../worker/src/providers/interface";
import { MockProvider } from "../worker/src/providers/mock";
import { spellPhone } from "../worker/src/relay/readBack";
import { createRelaySession, type RelayOutbound } from "../worker/src/relay/session";
import { simulateRelayCall } from "../worker/src/relay/simClient";
import { renderOwnerPage } from "../worker/src/relay/ownerPage";
import { tokenizeForRelay } from "../worker/src/relay/tokens";

const SHOP = {
  name: "Ridgeline Auto Repair",
  hours: "Mon–Fri 8 am–5 pm",
  services: ["oil change"],
  greeting: "Thanks for calling Ridgeline Auto Repair!",
};

function textOf(outbound: RelayOutbound[]): string {
  return outbound
    .filter((message): message is Extract<RelayOutbound, { type: "text" }> => message.type === "text")
    .map((message) => message.token)
    .join("");
}

describe("simulated Conversation Relay call", () => {
  it("setup, prompt, streamed reply, then interrupt", async () => {
    const result = await simulateRelayCall({
      shop: SHOP,
      prompts: ["I need an oil change"],
      interruptAfterTokens: 1,
      interruptHeard: "Great!",
    });

    const types = result.events.map((event) => `${event.direction} ${event.type}`);
    expect(types[0]).toBe("in setup");
    expect(types[1]).toBe("in prompt");
    expect(types[2]).toBe("out text");
    expect(types).toContain("in interrupt");
    expect(types.indexOf("out text")).toBeLessThan(types.indexOf("in interrupt"));

    const texts = result.outbound.filter((message) => message.type === "text");
    expect(texts).toHaveLength(1);
    expect(texts[0]).toMatchObject({ last: false, interruptible: true });
    expect(texts[0]!.token.startsWith("Great!")).toBe(true);
    expect(result.outbound.some((message) => message.type === "end")).toBe(false);
    expect(result.session.callState).toBe("listening");
    expect(result.session.snapshot().history.at(-1)?.text).toBe("Great!");

    const simFlag = (globalThis as { process?: { env?: { SIM_CALL?: string } } }).process?.env?.SIM_CALL;
    if (simFlag === "1") {
      console.log(result.events.map((event) => `${event.direction === "in" ? "→" : "←"} ${event.type}: ${event.text}`).join("\n"));
    }
  });

  it("reads the callback number back and saves an owner message card", async () => {
    const outbound: RelayOutbound[] = [];
    const session = createRelaySession({
      provider: new MockProvider(),
      shop: SHOP,
      send: (message) => outbound.push(message),
    });

    await session.handleMessage(JSON.stringify({
      type: "setup",
      callSid: "CA00000000000000000000000000000000",
      from: "+18005550100",
      to: "+18005550101",
    }));

    const prompt = () =>
      session.handleMessage(JSON.stringify({
        type: "prompt",
        voicePrompt: "Hello",
        lang: "en-US",
        last: true,
      }));

    await prompt();
    await prompt();
    await prompt();

    expect(session.callState).toBe("confirming");
    const spoken = textOf(outbound);
    expect(spoken).toContain(spellPhone("555-1234"));
    expect(spoken).toContain("5 5 5 1 2 3 4");
    expect(tokenizeForRelay(spoken).length).toBeGreaterThan(1);

    await prompt();
    expect(session.callState).toBe("ended");
    expect(outbound.at(-1)).toMatchObject({ type: "end" });

    const card = session.savedMessage;
    expect(card).not.toBeNull();
    expect(card).toMatchObject({
      callerName: "Test Caller",
      phone: "555-1234",
      reason: "Test reason",
      urgency: "normal",
      suggestedReply: "Call back Test Caller about their inquiry.",
    });

    const page = renderOwnerPage([card!]);
    expect(page).toContain("Test Caller");
    expect(page).toContain("555-1234");
    expect(page).toContain("Test reason");
    expect(page).toContain("normal");
    expect(page).toContain("Call back Test Caller about their inquiry.");
    expect(page).toContain("Callback number:");
  });

  it("aborts the provider call before any token is sent", async () => {
    const mock = new MockProvider();
    let release!: (signal: AbortSignal) => void;
    const started = new Promise<AbortSignal>((resolve) => {
      release = resolve;
    });
    const provider: LLMProvider = {
      async complete(system, history, signal) {
        release(signal!);
        await new Promise<void>((_resolve, reject) => {
          const fail = () => reject(new DOMException("The operation was aborted", "AbortError"));
          if (signal?.aborted) {
            fail();
            return;
          }
          signal?.addEventListener("abort", fail, { once: true });
        });
        return mock.complete(system, history, signal);
      },
    };
    const outbound: RelayOutbound[] = [];
    const session = createRelaySession({
      provider,
      shop: SHOP,
      send: (message) => outbound.push(message),
    });
    await session.handleMessage(JSON.stringify({ type: "setup", callSid: "CA1" }));
    const pending = session.handleMessage(JSON.stringify({
      type: "prompt",
      voicePrompt: "Hello",
      last: true,
    }));
    const signal = await started;
    await session.handleMessage(JSON.stringify({
      type: "interrupt",
      utteranceUntilInterrupt: "",
      durationUntilInterruptMs: 40,
    }));
    await pending;
    expect(signal.aborted).toBe(true);
    expect(outbound.filter((message) => message.type === "text")).toHaveLength(0);
    expect(session.callState).toBe("listening");
  });

  it("ignores a partial prompt and still answers dtmf, error, and the final prompt", async () => {
    let calls = 0;
    const mock = new MockProvider();
    const provider: LLMProvider = {
      async complete(system, history, signal) {
        calls += 1;
        return mock.complete(system, history, signal);
      },
    };
    const outbound: RelayOutbound[] = [];
    const session = createRelaySession({
      provider,
      shop: SHOP,
      send: (message) => outbound.push(message),
    });
    await session.handleMessage(JSON.stringify({ type: "setup", callSid: "CA1" }));
    await session.handleMessage(JSON.stringify({
      type: "prompt",
      voicePrompt: "not yet",
      last: false,
    }));
    expect(calls).toBe(0);

    await session.handleMessage(JSON.stringify({ type: "error", description: "bad frame" }));
    expect(session.errors).toEqual(["bad frame"]);
    expect(textOf(outbound)).toContain("say that again");

    await session.handleMessage(JSON.stringify({ type: "dtmf", digit: "5" }));
    expect(calls).toBe(1);
    expect(session.snapshot().history.some((turn: ConversationTurn) => turn.text.includes("pressed 5"))).toBe(true);

    await session.handleMessage("not json");
    expect(session.callState).toBe("listening");
  });

  it("restores history from a snapshot and continues the script", async () => {
    const first = createRelaySession({
      provider: new MockProvider(),
      shop: SHOP,
      send: () => undefined,
    });
    await first.handleMessage(JSON.stringify({ type: "setup", callSid: "CA1" }));
    await first.handleMessage(JSON.stringify({ type: "prompt", voicePrompt: "Hello", last: true }));
    const saved = first.snapshot();

    const outbound: RelayOutbound[] = [];
    const second = createRelaySession({
      provider: new MockProvider(),
      shop: SHOP,
      send: (message) => outbound.push(message),
      snapshot: saved,
    });
    expect(second.callState).toBe("listening");
    await second.handleMessage(JSON.stringify({ type: "prompt", voicePrompt: "Brakes", last: true }));
    expect(textOf(outbound)).toContain("best number");
  });
});
