---
inclusion: always
---
# Tech

## Constraints
- Must run from a public URL with zero install, including on an iPhone in Safari (judges and the builder both use phones).
- Must cost $0 to run during judging. No paid phone numbers.
- All code is public and open source (MIT). No secrets in the repo, no real customer data, no production Bella prompts.

## Stack
- Frontend: plain TypeScript + Vite, no framework. CSS for the skeuomorphic machine (no image-heavy assets).
- Voice in: Web Speech API (SpeechRecognition / webkitSpeechRecognition). Fallback: a text box "caller" mode when the browser lacks speech recognition.
- Voice out: Web Speech API speechSynthesis.
- Brain: one small serverless function (Cloudflare Worker) that proxies to an LLM API; the key lives only in the Worker's environment. Provider is configurable behind one interface (LLM_PROVIDER).
- Storage: browser localStorage for messages and shop settings (demo scope).
- Hosting: GitHub Pages for the frontend, Cloudflare Workers free tier for the function.
- Tests: Vitest; property-based tests with fast-check for the message extractor and the call state machine.

## Conventions
- Small pure modules; the call flow is an explicit state machine (idle, ringing, greeting, listening, thinking, speaking, confirming, ended).
- Every LLM response is parsed into a typed object and validated; on bad output, Bella asks the caller to repeat rather than crashing.
- Accessibility: every control reachable by keyboard, captions shown for everything Bella says.
