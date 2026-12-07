# Phone path

A Twilio number posts to `POST /api/voice`. The Worker checks `X-Twilio-Signature` and returns TwiML that connects Conversation Relay to `wss://<PUBLIC_BASE_URL>/api/voice/relay/<id>`. The socket is accepted by a SQLite Durable Object (`RelayRoom`), one object per call. The object hibernates between turns. A second object (`RelayInbox`) stores the owner message card.

The browser call and the phone call share `executeTurn` and `transition()`. The phone adapter does not keep a second copy of Bella's prompt, validator, or state table. `INTERRUPTED` is the one added edge: barge-in from `thinking`, `speaking`, or `confirming` returns to `listening`.

```mermaid
sequenceDiagram
  participant Caller
  participant Twilio
  participant Worker
  participant Room as RelayRoom
  participant Turn as executeTurn
  participant Inbox as RelayInbox
  Caller->>Twilio: Inbound call
  Twilio->>Worker: POST /api/voice (signed)
  Worker->>Twilio: TwiML ConversationRelay
  Twilio->>Worker: WebSocket upgrade (signed)
  Worker->>Room: forward to this call's object
  Twilio->>Room: setup
  Note over Room: CALL_PRESSED, RING_DONE, greeting, SPEECH_END
  Twilio->>Room: prompt (last=true)
  Room->>Turn: TurnRequest plus AbortSignal
  Turn-->>Room: TurnResponse
  Room->>Twilio: text tokens, last=true on the final token
  Note over Room: confirming_number reads the callback digits one by one
  Twilio->>Room: interrupt
  Note over Room: abort the provider call, INTERRUPTED, stop tokens
  Room->>Inbox: MessageRecord when the call ends
  Inbox-->>Caller: GET /owner shows the card
```

## Messages

Inbound: `setup`, `prompt`, `interrupt`, `dtmf`, `error`. A prompt with `last: false` is ignored. Anything else is ignored.

Outbound: `text` tokens (`interruptible: true`, `last: true` only on the final token) and `end` when `TurnResponse.endCall` is true.

An interrupt aborts the `AbortSignal` passed into `provider.complete` and does not wait for that call to finish. On a Durable Object, awaiting the model `fetch` opens the input gate, so the interrupt message can run while the model call is still in flight. The handler does not use `blockConcurrencyWhile` around that fetch, and it does not schedule timers, because either one would block hibernation.

## Callback number

When the turn's intent is `confirming_number` and `extract.phone` is set, the spoken tokens spell the digits (`555-1234` is spoken as `5 5 5 1 2 3 4`). The card keeps the original number. The state machine then sits in `confirming` until the caller answers.

## Owner card

`buildMessageRecord` builds the same record the browser inbox uses: caller name, callback number, reason, urgency, suggested reply, and the transcript. `GET /owner` renders it. `GET /api/messages` returns the JSON list. The public routes are GET-only. The call object posts the card straight to the inbox object.

## Config

All of it is env. See `worker/.dev.vars.example`. No secrets belong in the repo.

| Variable | Role |
|---|---|
| `TWILIO_AUTH_TOKEN` | HMAC key for both the webhook and the socket handshake |
| `PUBLIC_BASE_URL` | `https` origin Twilio uses. The signature is checked against this origin, and the socket URL is the `wss` form of it |
| `BELLA_SHOP_NAME` | Shop name |
| `BELLA_SHOP_HOURS` | Hours in the system prompt |
| `BELLA_SHOP_SERVICES` | Comma-separated services |
| `BELLA_SHOP_GREETING` | Welcome line, same sentence the browser speaks |
| `LLM_PROVIDER` | `mock` by default when unset. Tests use the mock |

## Local

```bash
npm test
npm run sim:call
cd worker && npx wrangler dev
```

`sim:call` does not open a socket and does not need Twilio. `wrangler dev` is still local; this repo does not deploy and does not change a live number.
