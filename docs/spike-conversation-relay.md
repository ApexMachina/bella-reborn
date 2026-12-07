# Spike: can a Cloudflare Worker host Conversation Relay?

Question: can this Worker host a Twilio Conversation Relay WebSocket for a call of several minutes? The handshake, the message types (`setup`, `prompt`, `interrupt`, `dtmf`, `error`), streamed text tokens, and cancelling in-flight generation. Limits that matter are CPU time, wall-clock duration, and hibernation.

Read on 7 Dec 2026 from:

- [Workers limits](https://developers.cloudflare.com/workers/platform/limits/)
- [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/)
- [Durable Object limits](https://developers.cloudflare.com/durable-objects/platform/limits/) (page `dateModified` 2026-11-13)
- [Durable Object pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/)
- [Durable Object lifecycle](https://developers.cloudflare.com/durable-objects/concepts/durable-object-lifecycle/)
- [Use WebSockets](https://developers.cloudflare.com/durable-objects/best-practices/websockets/)
- [Rules of Durable Objects](https://developers.cloudflare.com/durable-objects/best-practices/rules-of-durable-objects/)

This branch does not deploy, so nothing below was timed on Cloudflare's network. The protocol is proven locally. The duration and CPU numbers are the documented limits.

## Verdict

A plain Worker (`WebSocketPair` and `accept()` inside `fetch`) can speak the protocol, and it is the wrong host for a several-minute call on the free plan.

A SQLite Durable Object using the Hibernation WebSocket API can host it on the Workers Free plan, which is already this app's host. That is what `RelayRoom` does. No second host is required.

If Durable Objects were unavailable, the cheapest free-tier fallback that still accepts inbound WebSockets is Deno Deploy's free plan. Their own docs say the product sunsets in April 2027, and an isolate can be evicted while a socket is still active, so clients must reconnect. It is a worse fit than the Durable Object. It is not the plan for this app.

## Why a plain Worker falls short

A WebSocket accepted in a Worker fetch handler is one invocation. Pricing says the upgrade counts as one request and later messages do not. CPU on the free plan is 10 ms per invocation, so every turn shares that one budget. Waiting on the model does not count as CPU, but parsing, the system prompt, and tokenizing do, and they add up across the call. The paid plan's default is 30 seconds for that same single invocation, not a fresh 30 seconds per message.

Wall-clock duration of an HTTP request is unlimited while the client stays connected. That does not keep the socket safe. There is no hibernation for this API. A runtime update gives connections on the old process up to about 20 minutes, then drops them. The docs also say crashes and resource pressure can cut that short.

Free-plan subrequests are 50 per invocation. A long call that retries the model can hit that cap because the whole call is one invocation.

## Why a hibernating Durable Object fits

Durable Objects are on the Workers Free plan. New classes on that plan must use the SQLite backend (`new_sqlite_classes` in `worker/wrangler.toml`).

Documented limits that match a phone call:

| Limit | What the docs say | What it means for a call |
|---|---|---|
| CPU | 30 seconds per request by default. Each WebSocket message resets that budget. | One turn gets its own CPU budget. Model wait time is not CPU. |
| Wall time | Unlimited while the caller stays connected to the object. | A model round trip of a few seconds is fine. Do not hold the handler open for minutes. |
| Hibernation | After about 10 seconds with nothing in flight, the object is evicted. The WebSocket stays connected. In-memory state is discarded. Duration is not billed while the object is eligible to hibernate. | Silence between turns is the normal case. Persist the transcript or it is gone on wake. |
| `accept()` vs `acceptWebSocket` | Calling `accept()` bills duration for the whole time the socket is open and blocks hibernation. | The room uses `state.acceptWebSocket`. |
| Attachment size | `serializeAttachment` is capped at 16,384 bytes. | The transcript is stored with the storage API, not the attachment. |
| Free allowance | 100,000 requests/day and 13,000 GB-s/day. Incoming WebSocket messages are billed 20 to 1. | A demo day's calls sit inside that. Hibernated idle time does not spend the GB-s. |
| Timers | `setTimeout` / `setInterval` block hibernation. | This code does not schedule any. |
| Interrupts | Awaiting `fetch()` opens the input gate, so another WebSocket message can run. `blockConcurrencyWhile` around that fetch would delay the interrupt and can reset the object after 30 seconds. | Interrupt aborts the `AbortSignal` synchronously and does not wrap the model call. |

## What was proven here

The simulated client drives `RelaySession` with the mock provider. No Twilio account, no network.

`npm test` on 7 Dec 2026:

```
Test Files  9 passed (9)
Tests       146 passed (146)
```

`SIM_CALL=1 npx vitest run tests/conversationRelay.test.ts --reporter=verbose` printed:

```
→ setup: CA00000000000000000000000000000000
→ prompt: I need an oil change
← text: Great!
→ interrupt: Great!
```

That test asserts the order setup, then prompt, then a streamed token with `last: false`, then interrupt, then no further tokens. A second test blocks inside `provider.complete` and checks the `AbortSignal` fires before any token. A third walks the mock script until the callback number is spoken as `5 5 5 1 2 3 4`, the machine is in `confirming`, and the saved card has the caller name, callback number, reason, urgency, and suggested reply. `GET /owner` renders those fields. Signature tests cover the webhook and the `wss://` handshake, including the default-port variant.

A snapshot round-trip restores history onto a new session object. That is the state the Durable Object writes after each message so hibernation does not wipe the call. The object class itself was not booted in workerd in this run.

## Recommended shape, which this branch implements

Keep the browser and the phone on `executeTurn` and `transition()`. One `RelayRoom` per call. One `RelayInbox` for cards, rendered at `GET /owner`. Sign both the TwiML webhook and the socket upgrade with `TWILIO_AUTH_TOKEN`, against `PUBLIC_BASE_URL`. Default the model to mock when `LLM_PROVIDER` is unset. Tests stay on the mock.

Later work, not this milestone: streaming tokens out of the model before the JSON turn is complete (the current contract has to parse first, so the first spoken token waits on the full reply), silence handling without `setTimeout` inside the object, `applicationReconnect`, and a real Twilio number. Conversation Relay is not available on trial accounts, and this branch does not deploy or change any live number.
