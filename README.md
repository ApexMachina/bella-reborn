# Bella — Answering Machine Reborn

> The 1990s answering machine, resurrected. Bella answers your small shop's calls, has a real conversation, takes a useful message, and hands you a clean summary.

**Live demo:** LIVE_URL_TBD

---

## What it is

Small shops miss a lot of calls while hands are busy. Old voicemail captures garbled messages nobody returns. Bella fixes that: a retro answering machine on screen greets callers by name, asks what they need, confirms their callback number, and saves a tidy message card for the owner — name, phone, reason, urgency, and a suggested reply.

No real phone number required. It runs entirely in the browser using the Web Speech API for voice in and out, with a text-input fallback for browsers that don't support speech recognition (including most desktop browsers and older iOS Safari).

---

## Features

- **Skeuomorphic machine UI** — tan plastic body, blinking red LED, cassette spools, seven-segment message counter; CSS only, no image assets.
- **Bella voice** — greets callers, asks follow-up questions, confirms the callback number digit-by-digit, says goodbye.
- **Owner view** — message cards with caller name, phone, reason, urgency badge, and a suggested reply the owner can read back.
- **Settings drawer** — set shop name, hours, services, and greeting in seconds. Three built-in sample shops to try.
- **Any shop in seconds** — load a preset (auto repair, hair salon, feed store) or type your own config.
- **Works on iPhone Safari** — text-fallback activates automatically; `viewport-fit=cover` and safe-area insets keep the UI clear of the notch.

---

## Running locally

### Prerequisites

- Node ≥ 20 and npm (or pnpm)
- A Cloudflare account (free tier) if you want a real LLM backend; otherwise the browser mock runs everything locally.

### Frontend only (browser mock, no backend needed)

```bash
git clone https://github.com/YOUR_USERNAME/bella-reborn
cd bella-reborn
npm install
npm run dev        # → http://localhost:5173
```

The browser mock runs a scripted conversation locally: no API key, no network call.

### With a real LLM backend

1. Copy `worker/.dev.vars.example` to `worker/.dev.vars` and fill in one key:

```ini
LLM_PROVIDER=openai
OPENAI_API_KEY=sk-...
```

2. In one terminal, start the Worker:

```bash
cd worker && npx wrangler dev
```

3. In another terminal, start the frontend pointed at the local Worker:

```bash
VITE_WORKER_URL=http://localhost:8787 npm run dev
```

### Running tests

```bash
npm test          # vitest run (all 126 tests)
npm run test:watch
```

---

## Environment variables

| Variable | Where | Description |
|---|---|---|
| `VITE_WORKER_URL` | Frontend build | URL of the deployed Worker. Leave empty to use the browser mock. |
| `LLM_PROVIDER` | Worker (`wrangler.toml` or secret) | `openai` \| `anthropic` \| `gemini` \| `mock` |
| `OPENAI_API_KEY` | Worker secret | Required when `LLM_PROVIDER=openai` |
| `ANTHROPIC_API_KEY` | Worker secret | Required when `LLM_PROVIDER=anthropic` |
| `GEMINI_API_KEY` | Worker secret | Required when `LLM_PROVIDER=gemini` |

Set Worker secrets in production with `wrangler secret put OPENAI_API_KEY`. Never commit keys to the repo.

---

## Deploying

### Frontend → GitHub Pages

Push to `main`/`master`. The `deploy-pages.yml` workflow builds the Vite app and deploys the `dist/` output to GitHub Pages automatically.

Optionally set a repository variable `VITE_WORKER_URL` in GitHub → Settings → Variables → Actions to point the deployed frontend at your Worker.

### Worker → Cloudflare Workers

Push a tag starting with `v` (e.g. `v1.0.0`). The `deploy-worker.yml` workflow runs `wrangler deploy` using two repository secrets:

- `CLOUDFLARE_API_TOKEN` — a Cloudflare API token with *Edit Workers* permission.
- `CLOUDFLARE_ACCOUNT_ID` — your Cloudflare account ID (from the Workers dashboard).

Add these at GitHub → Settings → Secrets → Actions.

---

## Project structure

```
bella-reborn/
├── web/              Vite + plain TypeScript frontend
│   └── src/
│       ├── call/     State machine, speech in/out, API client, call controller
│       ├── machine/  Skeuomorphic UI, animations
│       ├── owner/    Message cards, owner inbox view
│       ├── settings/ Shop config drawer, sample shop presets
│       └── styles/   CSS tokens, machine, owner, settings
├── worker/           Cloudflare Worker
│   └── src/
│       ├── providers/ LLM provider interface + OpenAI, Anthropic, Gemini, Mock
│       ├── index.ts   Routing, CORS, provider selection
│       ├── turn.ts    POST /api/turn handler
│       ├── validator.ts JSON validation + retry
│       └── systemPrompt.ts System prompt builder
├── shared/           Types and JSON Schema shared between frontend and Worker
├── tests/            Vitest unit + property-based tests
└── .kiro/            Specs, steering docs, agent hooks
```

---

## How Kiro was used

Bella was built entirely with [Kiro](https://kiro.dev) as a collaborating agent.

### Steering docs

Three workspace steering documents (`.kiro/steering/product.md`, `structure.md`, `tech.md`) were written first and loaded on every agent turn. They told Kiro what Bella does, the directory layout it must follow, and the full tech stack including constraints (zero-cost hosting, no install, works on iPhone). This eliminated entire categories of wrong suggestions — Kiro never proposed React, never suggested a database, and never reached for a paid phone API.

### Requirements → design → tasks spec flow

The `.kiro/specs/answering-machine/` directory holds three linked documents written before any code:

- **`requirements.md`** captures the user-visible behaviour in numbered requirement IDs (R1–R6).
- **`design.md`** translates requirements into a concrete architecture: an explicit call state machine with eight states, a typed `TurnResponse` JSON Schema, the LLM provider interface, localStorage message format, and the system prompt contract.
- **`tasks.md`** breaks the design into 44 independently shippable tasks (T0–T7), each tagged with the requirement IDs it satisfies.

Kiro worked through the task list in order. Each task had a clear acceptance condition derived from the design; Kiro implemented the code and confirmed the task before moving on. This kept changes small and reviewable.

### Property-based tests from the spec

The design document called out specific property tests in §9. Kiro generated them verbatim:

- **State machine closure** (`tests/stateMachine.test.ts`): fast-check generates random sequences of events and asserts `transition()` never reaches an undefined state.
- **Message extractor round-trip** (`tests/messageExtractor.test.ts`): arbitrary `Extract` objects are built, written to a `MessageRecord`, and all required fields are verified present.
- **Validator adversarial fuzzing** (`tests/validator.test.ts`): arbitrary JSON strings are thrown at the validator; it must never throw uncaught and must always return a typed result or a `ParseError`.

These tests found two bugs during development: the validator retry logic swallowing the wrong error type, and the state machine not handling `CALL_AGAIN` from the `ended` state.

### Agent hooks

`.kiro/hooks/` wires two hooks into the development loop:

- **test-on-change**: runs `vitest run` automatically whenever files in `web/src/`, `worker/src/`, or `shared/` change, so regressions surface immediately.
- **secret-guard**: scans staged file content for patterns that look like API keys, real phone numbers, or business names from production. It reports violations as a warning before the agent continues.

---

## License

MIT © 2024 — See [LICENSE](LICENSE).
