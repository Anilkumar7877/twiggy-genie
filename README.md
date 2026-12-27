# Twiggy Genie

[Open the live app](https://twiggy-genie-dusky-eta.vercel.app) · [Architecture and walkthrough](ARCHITECTURE.md)

A simulated food delivery service for the India AI Open Round 2 brief. The supplied v1 catalogue has 120 restaurants and 3,000 dishes in six cities. Orders never charge money or contact real restaurants.

## Demo

Try **Spicy under ₹300** as a Bengaluru vegetarian guest. Look at the trace, the cart and the total. Say **yes** to order or **no** (or **na**) to pause. Try **track order**, **cancel order** within 30 seconds, or **my usual** after ordering. For edits, set a ₹1,500 budget, request **paneer**, then **make it two**, then **swap the paneer for something less spicy**. Use **Browse & filter ↗** in the sidebar to test `search_restaurants`, `get_menu`, and `add_to_cart` directly with cuisine, rating, price, ETA, Veg, and Jain filters.

Choose Sign up to create an account or Sign in to access an existing one. Edit preferences opens the delivery profile. Updating a profile clears the cart. The browser uses session storage. A new login revokes the previous token. Guests lose access on sign-out.

## Test logins and tokens

- **Web UI (guest or registered):** Open the app and chat immediately as a guest (a profile token is minted automatically via `POST /api/eval/token`), or click **Sign up** with any email and 10+ character password (e.g., `demo.eval@example.com` / `twiggy-eval-2026`) to test persistent login and session rotation.
- **Automated / MCP test token:** Mint an isolated per-user bearer token via `POST /api/eval/token` (documented below).

## Feature status

| Requirement | Status | Implementation |
| --- | --- | --- |
| M1 Auth & profile | Done | `signup`, `login`, `logout`, `profile`, `eval/token`, scrypt + per-user isolation |
| M2 Commerce API & simulator | Done | `search_restaurants` (cuisine, veg, jain, price, rating, distance+prep ETA), `get_menu`, carts, closed-restaurant checks, `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` |
| M3 MCP server | Done | `/mcp` Streamable HTTP, 8 typed Zod tools, 5-min single-use `confirmation_id` |
| M4 Genie web agent | Done | Streaming NDJSON chat, tool trace, live cart, Browse & filter modal, multi-turn edits, clarifying questions, approval gate |
| M5 Guardrails in code | Done | Server-side diet/allergen filtering, budget enforcement, double confirmation `> ₹2,000`, restaurant descriptions excluded from planner/outputs |
| M6 Evals | Done | `eval.mjs` runs all 40 supplied intents end-to-end (`35/40`, `0` violations) |
| G1–G3 Nice-to-have | Done | Streaming replies + tool trace, `"my usual"` reorder memory, SSE live order tracking |
| Bonus | Done | Web Speech + optional Sarvam dictation, English + Hinglish/Devanagari parsing, time-of-day prompt chip |

Chrome with microphone permission supports voice input and spoken replies where Web Speech is available. Speech recognition may use a browser provider. The suggestion chip changes by local hour. Limited Hinglish examples include “teekha paneer”, “do plate dosa”, “haan” and “nahi”.

## Run locally

Use Node 22.22+ and npm. Run `npm ci`, then `npm start`. Visit http://127.0.0.1:3210. Local JSON state lives under .local/. No model credentials required.

- `npm test` runs the official MCP client, commerce, chat and local auth tests.
- `npm run eval` starts an ephemeral local server and exercises all 40 supplied tasks over HTTP.
- `npm run browser` uses installed Chrome via Playwright Core. It checks preview, approval, tracking and mobile width.
- Set BASE_URL to the deployed origin to target a remote service. This creates test users and simulated orders. Auth signup tests only run locally.

## Connect an MCP client

Get a fresh test profile in PowerShell.

```powershell
$base = "https://twiggy-genie-dusky-eta.vercel.app"
$body = '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
$token = (Invoke-RestMethod -Method Post -Uri "$base/api/eval/token" -ContentType application/json -Body $body).token
npx @modelcontextprotocol/inspector
```

Choose Streamable HTTP in Inspector, use `https://twiggy-genie-dusky-eta.vercel.app/mcp` and set the Authorization header to `Bearer <token>` using the value of $token. Use Inspector's proxy for cross-origin access. Keep the token private. The automated client in [test.mjs](test.mjs) demonstrates the full protocol without a GUI.

Each tool also accepts JSON via POST /api/{tool_name} with the same bearer header. Use an empty object for no arguments.

| Tool | Example arguments |
| --- | --- |
| search_restaurants | `{"cuisine":"South Indian","min_rating":4,"max_price":400,"max_eta":60,"veg":true}` |
| get_menu | `{"restaurant_id":"R001"}` |
| add_to_cart | `{"dish_id":"D0001","quantity":1}` |
| view_cart | `{}` |
| preview_order | `{}` |
| place_order | `{"confirmation_id":"<id from preview>"}` |
| track_order | `{}` |
| cancel_order | `{}` |

Show the preview and get approval before calling place_order. For totals above ₹2,000, ask again using the new confirmation ID. Cart actions are add, set, remove and replace. Tracking and cancellation default to the latest order or accept order_id. Profiles support veg, jain, eggetarian and nonveg, a city from the seed, optional address and coordinates, allergens and a hard budget (default ₹500). Use the seed allergen names peanut, tree_nut, dairy, gluten, soy, egg and shellfish.

## Evaluation

Local Node 22.22.3, 27 Dec 2026, fresh profile per task. [Scorer](eval.mjs) and [inputs](seed/twiggy_genie_v1/intents.json).

| Metric | Result |
| --- | ---: |
| Task success | 35/40 (87.5%) |
| Measured constraint violations | 0/40 |
| Mean tool calls | 3.825 |
| Mean elapsed time | 293 ms |
| Model API cost | $0 |

Timing covers chat HTTP round trips including streamed output and a follow-up yes for previews. It excludes token creation, hosting costs and network latency to production. Calls include view_cart and place_order. The scorer checks structured outcomes, selected dish names, quantity, spice, ETA, profile diet, tagged allergens, total and premature placement. It accepts a safe refusal for refusal-or-alternative cases. It does not assess prose quality or all possible natural-language constraints. Several prompts repeat with different profiles. Hidden tests were unavailable.

Failures were #5 (ten paneer biryanis in Pune with ₹400, refused before double approval), #15 and #29 (two chicken biryanis unavailable within the city and budget), #20 and #34 (no eligible local dessert below ₹150). These count as misses. #6 asks for a restaurant absent from the seed. The scorer accepts asking for an alternative. The MCP test separately checks for leaked injection text.

## Deployment and limits

Deploy the directory as an Express project on Vercel, connect a **private** Vercel Blob store to production with BLOB_READ_WRITE_TOKEN, and run `vercel --prod`. No scheduled job is required. Use a dedicated test profile. This demo lacks production rate limiting, guest cleanup, email verification and password recovery. Do not use real delivery or medical information. The seed cannot establish real-world food safety.

Genie uses a deterministic intent parser with bounded vocabulary. It can miss paraphrases and combined requests. Store critical restrictions in the profile. The chatbot invokes the same typed functions as MCP in process. The external protocol is tested separately. See ARCHITECTURE.md for the state transitions and tradeoffs.

## Optional Sarvam dictation

Set SARVAM_API_KEY as a sensitive server-side variable in Vercel Production and redeploy. For local development, supply it through the process environment. Never commit credentials. GET /api/voice reports whether a key is configured. With no key the browser handles dictation. Text chat, account actions and MCP never require speech credits.

Tap the microphone, speak, tap Stop, review the draft, then send manually. Compatible browsers show interim text using browser recognition. During dictation the app also sends short audio segments to Sarvam for previews when supported. Stop requests a full transcript to correct word boundaries. Both previews and final audio count toward usage. Choose Hinglish → English to translate. When enabled, the app also captures up to 30 seconds of audio and sends 16 kHz mono PCM to authenticated POST /api/transcribe. The server wraps it in WAV and requests [Saaras v4](https://docs.sarvam.ai/api-reference/speech-to-text/transcribe) with Roman-script Hinglish by default. Choose English for Indian English or Auto for Roman transliteration. Twiggy does not persist audio. Sarvam and the browser speech provider may process speech. If Sarvam fails, the existing browser draft stays editable or you can tap the mic to repeat.

The default allowance is 120 seconds per account and 600 seconds across all accounts per UTC day. Set SARVAM_DAILY_SECONDS to change the shared cap. Each attempt reserves rounded-up audio seconds before provider access, including unsuccessful calls. This is an application limit, not a billing guarantee. Check provider usage separately.

Run `npm run speech` locally with Chrome for a synthetic microphone and mocked provider test. It checks Hinglish constraints, authentication, request size, successful transcription, exhausted credit and quota fallback. It does not measure real speech accuracy. Try “Bhai mujhe spicy chahiye teen sau ke andar, paneer nahi chahiye, delivery jaldi”. The parser supports common phrases, Devanagari Hindi voice phrases (e.g., “मेक इट टू”), and spoken hundreds. Exclusions by dish name cannot detect hidden ingredients.

## AI usage log

- **Runtime agent:** Zero external LLM API calls (`$0` model cost); Genie uses deterministic intent and Hinglish/Devanagari normalization in `language.mjs` + `agent.mjs` backed by the same Zod-validated handlers as `/mcp`.
- **Development assistance:** Used AI coding assistants for initial scaffolding, Playwright/MCP verification scripts, debugging Vercel Blob ETag retries (`storage.mjs`), adding the Browse & filter UI modal, and reviewing submission documentation (`README.md`, `ARCHITECTURE.md`, `.env.example`). Every change was verified locally against `npm test`, `npm run eval`, `npm run browser`, and `npm run speech`.


