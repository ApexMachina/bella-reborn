# Tasks: Answering Machine Reborn

Each task is independently shippable. Complete them in order; later tasks build on earlier ones.
Requirement IDs reference `requirements.md`.

---

## Phase 0 — Scaffold

- [x] **T0.1** Initialise the monorepo layout: create `/web`, `/worker`, `/shared`, `/tests` directories; add root `package.json` with workspaces and MIT `LICENSE`. *(no req — foundation)*
- [x] **T0.2** Configure Vite in `/web`: `vite.config.ts`, `tsconfig.json`, `index.html` entry point, bare `src/` directory tree matching the module map in design §2. *(R6)*
- [x] **T0.3** Configure the Cloudflare Worker project in `/worker`: `wrangler.toml`, `tsconfig.json`, `src/index.ts` stub that returns `200 OK`. *(R6)*
- [x] **T0.4** Add Vitest and fast-check to the root dev-dependencies; create `vitest.config.ts`; add `tests/` with a single passing smoke test so CI can run from the start. *(no req — foundation)*
- [x] **T0.5** Write shared types in `/shared/types.ts`: `CallState`, `CallEvent`, `TurnRequest`, `TurnResponse`, `TurnIntent`, `Extract`, `MessageRecord`, `ShopConfig`, `Urgency` exactly as specified in design §3–§4. *(R1, R2, R4, R5)*
- [x] **T0.6** Write `/shared/messageSchema.ts`: the JSON Schema object for `TurnResponse` from design §5; export it as a named const so both Worker and tests can import it. *(R2)*

---

## Phase 1 — Call State Machine

- [x] **T1.1** Implement the pure `transition(state, event): CallState` function in `web/src/call/stateMachine.ts`; cover all states and events from design §3; throw on illegal transitions. *(R1)*
- [x] **T1.2** Write `tests/stateMachine.test.ts`: unit tests for every legal transition and every illegal one; add the fast-check property test "transition closure" from design §9. *(R1)*
- [x] **T1.3** Implement `web/src/call/speechIn.ts`: wrap `SpeechRecognition` / `webkitSpeechRecognition`; expose `start()`, `stop()`, `onResult(cb)`, `onError(cb)`, `onSilence(seconds, cb)`; detect availability and export `speechAvailable: boolean`. *(R1)*
- [x] **T1.4** Implement the text-input fallback in `speechIn.ts`: when `speechAvailable` is false, render a `<textarea>` + Submit button that fires `onResult` on submit. *(R1)*
- [x] **T1.5** Implement `web/src/call/speechOut.ts`: wrap `speechSynthesis`; expose `speak(text, voiceName?): Promise<void>` that resolves when utterance ends; export `ttsAvailable: boolean`. *(R1)*
- [x] **T1.6** Implement `web/src/call/captionBar.ts`: DOM element that shows the latest `role: bella | caller` utterance; updated from `callController`. *(R1)*

---

## Phase 2 — Worker and LLM Integration

- [ ] **T2.1** Implement `worker/src/providers/interface.ts`: the `LLMProvider` interface with `complete(systemPrompt: string, history: ConversationTurn[]): Promise<string>`. *(R2, R6)*
- [ ] **T2.2** Implement `worker/src/providers/mock.ts`: a deterministic provider that returns a scripted greeting, asks for name, asks for number, confirms it, and fires `endCall: true`; used in all automated tests. *(R2)*
- [ ] **T2.3** Implement `worker/src/providers/openai.ts` and `worker/src/providers/anthropic.ts`; select the active provider via the `LLM_PROVIDER` env var in `worker/src/index.ts`. *(R2, R6)*
- [ ] **T2.4** Implement `worker/src/systemPrompt.ts`: `buildSystemPrompt(shopConfig: ShopConfig): string` that inlines shop config and the `TurnResponse` JSON Schema from design §5. *(R2, R3)*
- [ ] **T2.5** Implement `worker/src/validator.ts`: parse LLM output as JSON, validate against the schema, retry once on failure, return `TurnResponse` or throw a typed `ParseError`; write `tests/validator.test.ts` with unit + fast-check adversarial tests from design §9. *(R2)*
- [ ] **T2.6** Implement `worker/src/turn.ts`: the `/api/turn` POST handler; validate `TurnRequest`, call `buildSystemPrompt`, call the LLM provider, validate the response, return JSON; return typed HTTP errors per design §6. *(R2, R6)*
- [ ] **T2.7** Wire CORS and routing in `worker/src/index.ts`; ensure `OPTIONS` pre-flight returns `200` with correct headers. *(R6)*

---

## Phase 3 — Call Controller

- [ ] **T3.1** Implement `web/src/call/apiClient.ts`: `postTurn(req: TurnRequest): Promise<TurnResponse>`; map HTTP errors and network failures to `TURN_ERROR` per design §7; write `tests/apiClient.test.ts`. *(R2)*
- [ ] **T3.2** Implement `web/src/call/callController.ts`: instantiate state machine, speech in/out, silence timers, 95 s hard-timeout; wire all events through `transition()`; dispatch `CallEvent`s and execute side effects per design §3. *(R1, R2, R3)*
- [ ] **T3.3** Add silence-timer behaviour: 8 s prompt on first silence, polite farewell on second silence; ensure the fast-check silence timer property test from design §9 passes. *(R1)*
- [ ] **T3.4** Add the out-of-scope guard in `callController.ts`: when `TurnResponse.intent === "out_of_scope"`, speak the canned "the owner will follow up" line without ending the call. *(R3)*
- [ ] **T3.5** Add the `confirming_number` flow: when `intent === "confirming_number"`, transition to `confirming`; on "yes" continue, on correction re-enter `listening` with a re-ask. *(R2)*

---

## Phase 4 — Machine UI

- [ ] **T4.1** Build the skeuomorphic machine shell in `web/src/styles/machine.css`: tan plastic body, bevelled edges, screen area, button area — CSS only, no image assets. *(R4, R6)*
- [ ] **T4.2** Add the seven-segment message counter in `machine.css` and `MachineUI.ts`: renders `bella.messages.length` unhandled messages; updates on storage event. *(R4)*
- [ ] **T4.3** Add the blinking red LED in `MachineUI.ts` and `animations.ts`: blinks when `bella.messages` contains any `handled: false` record; stops when owner opens the owner view. *(R4)*
- [ ] **T4.4** Add the cassette and rewind animation in `animations.ts`: cassette spools spin during a call; on `ended` trigger a 2 s rewind animation then stop. *(R4)*
- [ ] **T4.5** Wire the big green call button: `CALL_PRESSED` event → `callController.start()`; disable during active call; re-enable on `ended`. Keyboard accessible (`Enter` / `Space`). *(R1, R6)*
- [ ] **T4.6** Wire the hang-up button: fires `ended` from any active state; Bella says a brief goodbye before the state fully transitions. Keyboard accessible. *(R1)*
- [ ] **T4.7** Show the caption bar during active calls; hide it in `idle` and `ended`. *(R1)*

---

## Phase 5 — Owner View

- [ ] **T5.1** Implement `web/src/owner/messageCard.ts`: renders one `MessageRecord` as a card showing caller name, phone, reason, urgency badge, suggested reply, timestamp; "Mark handled" and "Delete" buttons. *(R4)*
- [ ] **T5.2** Implement `web/src/owner/ownerView.ts`: reads `bella.messages` from localStorage; renders cards newest-first; listens for `storage` events to refresh without reload. *(R4)*
- [ ] **T5.3** Add the Play function: when owner clicks Play on a card, `speechSynthesis` speaks a one-line summary (name + reason). *(R4)*
- [ ] **T5.4** Implement mark-handled: sets `handled: true` on the record, persists to localStorage, removes the LED blink if no unhandled messages remain. *(R4)*
- [ ] **T5.5** Implement delete: removes the record from localStorage with a confirmation prompt; updates the counter. *(R4)*
- [ ] **T5.6** Write `tests/messageExtractor.test.ts`: mapping + fast-check round-trip fidelity tests from design §9. *(R2)*

---

## Phase 6 — Settings

- [ ] **T6.1** Implement `web/src/settings/sampleShops.ts`: three `ShopConfig` presets (auto repair, hair salon, feed store) from design §8. *(R5)*
- [ ] **T6.2** Write `tests/sampleShops.test.ts`: each preset is a valid `ShopConfig`; loading a preset and running a scripted two-turn call with the mock provider produces a `MessageRecord` with all required fields. *(R5)*
- [ ] **T6.3** Implement `web/src/settings/settingsDrawer.ts`: slide-out drawer with form fields for name, hours, services (comma-separated), greeting; Save writes to `bella.shop`; Cancel discards; "Load this shop" buttons for each preset. *(R5)*
- [ ] **T6.4** Ensure `callController.ts` reads `ShopConfig` from localStorage at the start of each call (not at page load), so a settings change before the next call takes effect. *(R5)*

---

## Phase 7 — Polish and Delivery

- [ ] **T7.1** Accessibility pass: every interactive element has an `aria-label`; caption bar has `role="status" aria-live="polite"`; focus ring visible; tab order logical; test with keyboard-only navigation. *(R1, R6)*
- [ ] **T7.2** iPhone Safari compatibility pass: test `webkitSpeechRecognition` detection; ensure text-fallback activates on Safari; test `speechSynthesis` voice selection; fix any CSS that breaks on mobile viewport. *(R6)*
- [ ] **T7.3** Security review: confirm no `ShopConfig`, API key, or message data is logged or sent anywhere outside Worker; confirm CORS policy is not broader than needed; confirm localStorage data contains no PII beyond what the caller provided. *(R6)*
- [ ] **T7.4** Set up GitHub Actions CI: `vitest run` on push; Wrangler deploy on tag. *(no req — ops)*
- [ ] **T7.5** Configure GitHub Pages deployment for `/web` dist output. *(R6)*
- [ ] **T7.6** Write `README.md`: what it is, live URL, one-command local run (`pnpm dev`), environment variable setup for the Worker, section on how Kiro was used. *(R6)*
- [ ] **T7.7** Final end-to-end smoke test: open the live URL on desktop Chrome and iPhone Safari, complete one call for each of the three sample shops, verify a `MessageRecord` appears in the owner view with all fields populated. *(R1, R2, R3, R4, R5, R6)*
