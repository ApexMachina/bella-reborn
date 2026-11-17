# Design: Answering Machine Reborn

## 1. Architecture Overview

```
┌─────────────────────────────────────────────────────┐
│  Browser (GitHub Pages)                             │
│                                                     │
│  ┌──────────┐  ┌──────────┐  ┌──────────────────┐  │
│  │ /machine │  │  /call   │  │     /owner       │  │
│  │  UI skin │  │ state    │  │  message cards   │  │
│  │ cassette │  │ machine  │  │  mark / delete   │  │
│  │ counter  │  │ captions │  └──────────────────┘  │
│  │ red light│  └────┬─────┘                        │
│  └──────────┘       │                              │
│                     │ CallEvent                    │
│           ┌─────────▼──────────┐                   │
│           │  Web Speech API    │                   │
│           │  SpeechRecognition │                   │
│           │  speechSynthesis   │                   │
│           └─────────┬──────────┘                   │
│                     │ /api/turn  (JSON POST)        │
└─────────────────────┼───────────────────────────────┘
                      │ HTTPS
┌─────────────────────▼───────────────────────────────┐
│  Cloudflare Worker (free tier)                      │
│                                                     │
│  src/index.ts  — request routing, CORS, auth        │
│  src/providers/openai.ts   ─┐                       │
│  src/providers/anthropic.ts ├─ LLMProvider interface│
│  src/providers/mock.ts     ─┘                       │
│                                                     │
│  LLM_PROVIDER env var selects at runtime            │
│  API key lives only in Worker env                   │
└─────────────────────────────────────────────────────┘
```

**Data flow for one conversation turn:**
1. SpeechRecognition fires a `result` event with caller text.
2. The call state machine transitions to `thinking` and POSTs `/api/turn` with the full conversation history plus shop config.
3. The Worker validates the request, injects the system prompt (never exposed to the browser), and forwards to the LLM.
4. The Worker parses and validates the LLM JSON response; on failure it retries once, then returns a typed error.
5. The state machine receives `TurnResponse`, speaks `Bella.text` via speechSynthesis, and transitions to the next state.
6. On `ended`, the browser builds a `MessageRecord` from the final `TurnResponse.extract` and writes it to localStorage.

---

## 2. Module Map

```
web/src/
  machine/
    MachineUI.ts        — DOM bindings: cassette animation, counter, red light
    animations.ts       — rewind, blink, tick helpers (requestAnimationFrame)
  call/
    stateMachine.ts     — CallState enum + transition function (pure)
    callController.ts   — wires speech APIs to the state machine
    speechIn.ts         — SpeechRecognition wrapper + text-input fallback
    speechOut.ts        — speechSynthesis wrapper; fires captions
    captionBar.ts       — live caption DOM element
    apiClient.ts        — fetch wrapper for POST /api/turn
  owner/
    ownerView.ts        — renders MessageRecord list, handles play/mark/delete
    messageCard.ts      — single card component
  settings/
    settingsDrawer.ts   — form → ShopConfig → localStorage
    sampleShops.ts      — three preset ShopConfig objects
  styles/
    machine.css
    owner.css
    settings.css
    tokens.css          — colour and font custom properties

shared/
  types.ts              — CallState, TurnRequest, TurnResponse, MessageRecord,
                          ShopConfig, Urgency (all exported, used by both sides)
  messageSchema.ts      — JSON Schema for MessageRecord (used by Worker validator)

worker/src/
  index.ts              — fetch handler, routing, CORS
  turn.ts               — /api/turn handler: validate → prompt → LLM → validate → respond
  systemPrompt.ts       — builds the system prompt from ShopConfig (never leaves Worker)
  validator.ts          — TurnResponse JSON schema validation + retry logic
  providers/
    interface.ts        — LLMProvider interface
    openai.ts
    anthropic.ts
    mock.ts             — deterministic provider for tests

tests/
  stateMachine.test.ts        — unit + property-based tests
  messageExtractor.test.ts    — property-based tests
  validator.test.ts           — unit tests
  apiClient.test.ts           — unit tests (fetch mock)
  sampleShops.test.ts         — integration smoke test
```

---

## 3. Call State Machine

### States

| State        | Description                                                   |
|--------------|---------------------------------------------------------------|
| `idle`       | Machine at rest; call button enabled                         |
| `ringing`    | Ring tone plays; transitions to `greeting` after ~2 s        |
| `greeting`   | Bella speaks the opening line; transitions to `listening`    |
| `listening`  | SpeechRecognition active; 8 s silence timer running          |
| `thinking`   | POST /api/turn in flight; recognition paused                 |
| `speaking`   | speechSynthesis playing Bella's reply; recognition paused    |
| `confirming` | Bella is reading back a phone number; waiting for yes/no     |
| `ended`      | Call complete; message saved; machine animations fire        |

### Transitions

```
idle        ──[CALL_PRESSED]──────────────────────► ringing
ringing     ──[RING_DONE]──────────────────────────► greeting
greeting    ──[SPEECH_END]─────────────────────────► listening
listening   ──[SPEECH_RESULT(text)]─────────────────► thinking
listening   ──[SILENCE_TIMEOUT, attempt=1]──────────► speaking  (Bella prompts)
listening   ──[SILENCE_TIMEOUT, attempt=2]──────────► ended     (Bella ends politely)
thinking    ──[TURN_OK(response)]────────────────────► speaking | confirming | ended
thinking    ──[TURN_ERROR]──────────────────────────► speaking  (Bella: "say again")
speaking    ──[SPEECH_END, next=listening]──────────► listening
speaking    ──[SPEECH_END, next=ended]──────────────► ended
confirming  ──[SPEECH_RESULT("yes"|similar)]────────► speaking  (Bella confirms)
confirming  ──[SPEECH_RESULT("no"|correction)]──────► listening (Bella re-asks number)
ended       ──[CALL_AGAIN]──────────────────────────► idle
```

### Pure transition function signature

```typescript
function transition(state: CallState, event: CallEvent): CallState
```

`CallEvent` is a discriminated union; `transition` has no side effects and throws on illegal transitions. All side effects (speech, fetch, timers) live in `callController.ts`.

---

## 4. Data Model

### ShopConfig (localStorage key: `bella.shop`)

```typescript
interface ShopConfig {
  name: string;         // "Ridgeline Auto Repair"
  hours: string;        // "Mon–Fri 8 am–5 pm"
  services: string[];   // ["oil change", "brakes", "tires"]
  greeting: string;     // "Thanks for calling Ridgeline!"
  voiceName?: string;   // SpeechSynthesis voice name, optional
}
```

### TurnRequest (browser → Worker)

```typescript
interface TurnRequest {
  shopConfig: ShopConfig;
  history: ConversationTurn[];   // full transcript so far
  callerUtterance: string;       // latest caller text
}

interface ConversationTurn {
  role: "bella" | "caller";
  text: string;
}
```

### TurnResponse (Worker → browser)

```typescript
interface TurnResponse {
  bellaText: string;           // what Bella says next
  intent: TurnIntent;          // what Bella is doing
  extract: Partial<Extract>;   // fields gathered so far
  endCall: boolean;            // true → transition to ended
}

type TurnIntent =
  | "greeting"
  | "asking_name"
  | "asking_reason"
  | "asking_number"
  | "confirming_number"
  | "out_of_scope"
  | "farewell";

interface Extract {
  callerName: string;
  phone: string;
  reason: string;
  urgency: "low" | "normal" | "urgent";
  suggestedReply: string;
}
```

### MessageRecord (localStorage key: `bella.messages`)

```typescript
interface MessageRecord {
  id: string;             // crypto.randomUUID()
  timestamp: string;      // ISO 8601
  callerName: string;
  phone: string;
  reason: string;
  urgency: "low" | "normal" | "urgent";
  suggestedReply: string;
  transcript: ConversationTurn[];
  handled: boolean;
}
```

`MessageRecord[]` is stored as JSON in `bella.messages`. The array is prepended (newest first) on each new message.

---

## 5. LLM Prompt Contract

### System prompt structure (Worker only, never sent to browser)

```
You are Bella, the AI receptionist for {shopConfig.name}.
Shop hours: {shopConfig.hours}
Services: {shopConfig.services.join(", ")}

Your job: greet callers warmly, collect their name, callback number,
and the reason for their call, then end the call.

Rules (never break these):
- Do not book appointments, quote prices, take payments, or give
  medical, legal, or dosing advice. Say the owner will follow up.
- If asked whether you are a person, say you are an AI answering for the shop.
- Keep responses short — one or two sentences. Keep the total call under 90 s.
- When you have the caller's phone number, read it back digit-by-digit for confirmation.
- Once you have name + phone + reason (or the caller refuses), set endCall=true and say goodbye.

You MUST respond with ONLY valid JSON matching this schema — no other text:
{schema}
```

The `{schema}` placeholder is the JSON Schema for `TurnResponse` (defined below). The Worker inlines it on every request.

### TurnResponse JSON Schema

```json
{
  "$schema": "http://json-schema.org/draft-07/schema#",
  "type": "object",
  "required": ["bellaText", "intent", "extract", "endCall"],
  "additionalProperties": false,
  "properties": {
    "bellaText": { "type": "string", "minLength": 1, "maxLength": 300 },
    "intent": {
      "type": "string",
      "enum": ["greeting","asking_name","asking_reason","asking_number",
               "confirming_number","out_of_scope","farewell"]
    },
    "extract": {
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "callerName":      { "type": "string" },
        "phone":           { "type": "string" },
        "reason":          { "type": "string" },
        "urgency":         { "type": "string", "enum": ["low","normal","urgent"] },
        "suggestedReply":  { "type": "string" }
      }
    },
    "endCall": { "type": "boolean" }
  }
}
```

### Validation and retry (Worker)

1. Parse LLM output as JSON. If `JSON.parse` throws, go to step 3.
2. Validate against the schema. If valid, return `TurnResponse` to the browser.
3. Retry once: append `"Your last response was not valid JSON matching the schema. Try again."` to the message list and re-call the LLM.
4. If the second attempt also fails, return `HTTP 422` with `{ error: "parse_failure" }`.
5. The browser state machine catches `TURN_ERROR` and transitions to `speaking` with a canned "Could you say that again?" line.

---

## 6. API Contract

### POST `/api/turn`

**Request headers:** `Content-Type: application/json`

**Request body:** `TurnRequest` (see §4)

**Success response (200):**
```json
{
  "bellaText": "...",
  "intent": "asking_name",
  "extract": {},
  "endCall": false
}
```

**Error responses:**

| Status | `error` field      | Meaning                            |
|--------|--------------------|------------------------------------|
| 400    | `bad_request`      | Request body failed schema check   |
| 422    | `parse_failure`    | LLM output invalid after retry     |
| 500    | `provider_error`   | Upstream LLM returned an error     |
| 503    | `unavailable`      | LLM provider unreachable           |

**CORS:** Worker returns `Access-Control-Allow-Origin: *` on all responses. The Worker does not use cookies or session tokens; the system prompt is the only secret and lives in the Worker env.

---

## 7. Error Handling

| Failure                            | Handling                                                                 |
|------------------------------------|--------------------------------------------------------------------------|
| SpeechRecognition unavailable      | Detected at page load; text-input fallback shown instead of mic          |
| SpeechRecognition `error` event    | Log; show caption "Didn't catch that" and re-enter `listening`           |
| speechSynthesis unavailable        | Caption shown; audio skipped silently                                    |
| `/api/turn` network error          | Retry once after 1 s; on second failure transition to `ended` with canned farewell |
| LLM parse failure (422)            | `TURN_ERROR` event; Bella says "Could you repeat that?" and re-enters `listening` |
| LLM provider error (500/503)       | Same as network error above                                              |
| Call exceeds 90 s                  | A `HARD_TIMEOUT` timer fires `ended` after 95 s regardless of state     |
| localStorage full                  | Catch `QuotaExceededError`; alert owner to delete old messages           |
| Settings invalid / missing         | Fall back to default ShopConfig (generic shop name, no services listed)  |

---

## 8. Settings and Sample Shops

`settingsDrawer.ts` reads/writes `ShopConfig` to `bella.shop` in localStorage. Changes take effect on the next call (not mid-call).

Three preset `ShopConfig` objects in `sampleShops.ts`:
- **Ridgeline Auto Repair** — services: oil change, brakes, tires, diagnostics
- **Main Street Salon** — services: cut, color, highlights, blowout
- **Valley Feed Store** — services: hay, grain, livestock feed, fencing supplies

Each can be loaded with one tap ("Load this shop"), which writes the preset to `bella.shop` and closes the drawer.

---

## 9. Testing Strategy

### Unit tests (`tests/`)

| File                          | What is tested                                                   |
|-------------------------------|------------------------------------------------------------------|
| `stateMachine.test.ts`        | Every legal transition; every illegal transition throws          |
| `validator.test.ts`           | Valid TurnResponse passes; each required field missing fails; extra fields fail |
| `apiClient.test.ts`           | 200 success path; 422 mapped to `TURN_ERROR`; network error mapped to `TURN_ERROR` |
| `messageExtractor.test.ts`    | `Extract` → `MessageRecord` mapping; timestamp is ISO 8601; `id` is a UUID |
| `sampleShops.test.ts`         | Each preset loads and produces a valid `ShopConfig`             |

### Property-based tests (fast-check)

**`stateMachine.test.ts` — transition closure**
```
∀ sequence of valid events starting from idle:
  transition never throws and always returns a known CallState
```

**`messageExtractor.test.ts` — round-trip fidelity**
```
∀ arbitrary Extract with valid urgency enum:
  phone digits survive extraction unchanged
  callerName is trimmed but not otherwise modified
  urgency is always one of "low" | "normal" | "urgent"
```

**`validator.test.ts` — schema adversarial inputs**
```
∀ arbitrary JSON object:
  validator.validate(x) never throws — it always returns true or false
```

**`speechIn.test.ts` — silence timer**
```
∀ call duration in [0, 95] seconds with arbitrary silence gaps:
  SILENCE_TIMEOUT fires at most twice per call
  second SILENCE_TIMEOUT always precedes or coincides with HARD_TIMEOUT
```

### Integration / smoke tests

- `sampleShops.test.ts` spins up the mock LLM provider, runs a scripted two-turn call for each sample shop, and asserts that a `MessageRecord` with all required fields is produced.
- Run with `vitest run`; no network calls (mock provider only).

### What is not tested here
- Visual regression of the skeuomorphic UI (out of scope for this spec).
- Real LLM provider responses (covered by manual demo during judging).
