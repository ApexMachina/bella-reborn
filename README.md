# Bella — Answering Machine Reborn

> The 1990s answering machine, resurrected. Bella answers your small shop's calls, has a real conversation, takes a useful message, and hands you a clean summary.

**Live demo:** https://bella-reborn.dojostudios.workers.dev (no sign-in, runs on a free Cloudflare Worker with Gemini)

**Demo video:** https://youtu.be/SUHL0oADVzM

Built with [Kiro](https://kiro.dev) for Kiroween 2026, Resurrection category. See [KIRO.md](KIRO.md) for exactly how.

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
git clone https://github.com/ApexMachina/bella-reborn
cd bella-reborn
npm install
npm run dev        # → http://localhost:5173
```

The browser mock runs a scripted conversation locally: no API key, no network call.

### With a real LLM backend

1. Copy `worker/.dev.vars.example` to `worker/.dev.vars` and fill in one key:

```ini
LLM_PROVIDER=gemini
GEMINI_API_KEY=your-key-here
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
| `LLM_PROVIDER` | Worker (`wrangler.toml`) | `gemini` (live default) \| `openai` \| `anthropic` \| `mock` |
| `OPENAI_API_KEY` | Worker secret | Required when `LLM_PROVIDER=openai` |
| `ANTHROPIC_API_KEY` | Worker secret | Required when `LLM_PROVIDER=anthropic` |
| `GEMINI_API_KEY` | Worker secret | Required when `LLM_PROVIDER=gemini` |

Set Worker secrets in production with `wrangler secret put OPENAI_API_KEY`. Never commit keys to the repo.

---

## Deploying

### Frontend → GitHub Pages

Push to `main`/`master`. The `deploy-pages.yml` workflow builds the Vite app and deploys the `dist/` output to GitHub Pages automatically.

Optionally set a repository variable `VITE_WORKER_URL` in GitHub → Settings → Variables → Actions to point the deployed frontend at your Worker.

### One Worker for app + API (how the live demo runs)

```bash
npx wrangler secret put GEMINI_API_KEY --config worker/wrangler.toml
npm run deploy   # builds the app with VITE_WORKER_URL=/api/turn, embeds it in the Worker, deploys
```

### Worker → Cloudflare Workers (CI)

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

Short version (full write-up in [KIRO.md](KIRO.md)):

- **Kiro CLI**, run in a cloud sandbox and steered from an iPhone.
- **Steering docs** (`.kiro/steering/`): product, tech constraints ($0, zero install, iPhone Safari, no real data), structure.
- **Spec-driven**: `requirements.md` (R1–R6, EARS style) → Kiro-generated `design.md` (8-state call machine, JSON contracts) → Kiro-generated `tasks.md` (48 tasks, 8 phases), implemented phase by phase.
- **Property-based tests** with fast-check from the design's testing section; 126 tests pass.
- **Agent hooks** (`.kiro/hooks/`): test-on-change and secret-guard.

---

## License

MIT © 2026 Jeremy Alvarado. See [LICENSE](LICENSE).
