# Hook: Secret and PII guard

**Trigger:** Before any file write or git commit

**Purpose:** Prevent API keys, real business data, or caller PII from entering the repository or the browser bundle.

**Checks to perform:**

1. **API key patterns** — flag any string matching these patterns in staged or written content:
   - `sk-[A-Za-z0-9]{20,}` (OpenAI)
   - `sk-ant-[A-Za-z0-9\-]{20,}` (Anthropic)
   - `AIza[A-Za-z0-9\-_]{35}` (Google/Gemini)
   - Any key with `_API_KEY` as a suffix followed by `=` and a non-placeholder value

2. **Real business names** — flag names that look like real Veneta, Oregon businesses (not "My Shop", "Ridgeline Auto Repair", "Bella's Hair Studio", "Valley Feed Store") being hardcoded in source files outside of `sampleShops.ts`.

3. **Phone numbers** — flag any string that looks like a real 10-digit US phone number (`\b[2-9]\d{2}[.-]?\d{3}[.-]?\d{4}\b`) in source files outside of test fixtures.

4. **Worker env vars** — confirm that `wrangler.toml` does not contain a non-placeholder value for any `*_API_KEY` variable.

**On finding a violation:** Report the file name, line number, and matched pattern. Block the action and ask the user to confirm before proceeding. Never silently discard a potential key.

**False-positive handling:** Strings inside code comments explaining what a variable is for (e.g. `# Set OPENAI_API_KEY here`) are not violations.
