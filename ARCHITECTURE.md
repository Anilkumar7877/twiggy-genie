# Architecture and walkthrough

## System diagram

```mermaid
flowchart LR
  User["User (Web UI / Voice)"] --> Web["public/ (HTML/CSS/JS)"]
  MCPClient["External MCP Client (Claude, Cursor, Inspector)"] -->|Streamable HTTP POST /mcp| Server["server.mjs (Express + Auth)"]
  Web -->|POST /api/chat, /api/transcribe, /api/:tool| Server
  Web -->|GET /api/events SSE| Server
  Server --> Agent["agent.mjs + language.mjs (Genie Planner)"]
  Agent -->|In-process tool calls| Commerce["commerce.mjs (Guardrails + Filters + Simulator)"]
  Server -->|MCP tool handlers| Commerce
  Commerce --> Seed["seed/twiggy_genie_v1 (120 restaurants, 3000 dishes)"]
  Server --> Storage["storage.mjs (.local JSON / Private Vercel Blob)"]
  Server -.->|Optional PCM WAV| Smallest["Smallest AI Pulse STT"]
```

## Request paths

- A remote MCP client posts to `/mcp`. Express authenticates the bearer token, creates a stateless SDK transport (`StreamableHTTPServerTransport`), and registers the eight Zod input and output schemas in [commerce.mjs](commerce.mjs).
- The browser posts to `/api/chat`. [agent.mjs](agent.mjs) selects the same tool handlers in process and records calls. The server commits before streaming trace entries and reply words as NDJSON. The words come from templates, and the client renders supplied data with `textContent`.
- REST callers (including the UI’s **Browse & filter** modal) post JSON directly to `/api/{tool_name}`. All three paths start with the authenticated user document; tool arguments cannot select an owner.

## Data model

- **Seed Restaurant (`restaurants.json`, 120 rows):** `id` (`R001`–`R120`), `name`, `city`, `cuisine`, `description` (never exposed to clients or planner), `lat`, `lng`, `rating`, `open_hours`, `is_open`, `price_band`.
- **Seed Dish (`dishes.json`, 3,000 rows):** `id` (`D0001`–`D3000`), `restaurant_id`, `name`, `veg_type` (`veg` | `egg` | `nonveg`), `jain_friendly`, `spice_level` (`1`–`5`), `allergens[]`, `price`, `prep_minutes`, `rating`.
- **User Account Document (per-user private JSON in `.local/<id>` or Vercel Blob `<id>`):**
  - `profile`: `{ city, address?, lat?, lng?, diet, allergens[], budget }`
  - `lines`: `{ [dish_id]: quantity }` (active cart map)
  - `pending?`: `{ confirmation_id, expires_at, requires_double_confirmation }`
  - `orders[]`: immutable order snapshots `{ order_id, items[], total, eta_minutes, created_at, cancelled? }`
  - `salt?`, `key?` (scrypt verifier for registered accounts), `session` (SHA-256 token digest), `expiry`

## State and isolation

The seed JSON joins dishes to restaurants through `restaurant_id`. Guest keys are random 256-bit hex IDs; registered keys derive from SHA-256 of normalized email. Passwords use `scrypt` with a random salt. Bearer tokens include a 256-bit random secret and expire after seven days.

Storage uses private Blob reads without cache (`useCache: false`) and conditional writes (`ifMatch: etag`). Creation forbids overwrite so two competing checkouts cannot overwrite the same document version. On Vercel Blob, if a conditional write hits a stale HTTP `get()` ETag while the underlying JSON document is unchanged, `storage.mjs` verifies the document and refreshes the authoritative ETag via `head()` before retrying; genuine concurrent modifications still fail safely. Locally, the single Node process compares file digests before atomic rename replacement.

## Eligibility and timing

The code treats `is_open` as authoritative and `city` equality as serviceability. Restaurants and dishes pass profile checks before ranking, and extra search restrictions narrow results. `jain` requires `veg` + `jain_friendly`; `eggetarian` permits `egg` and `veg`. Allergy checks combine seed tags, aliases (`nut`, `milk`, `seafood`, `prawn`, `groundnut`, `wheat`, `soya`), and dish-name patterns. Restaurant descriptions never enter responses or planner input, blocking prompt injections in seed data.

Travel minutes are `ceil(3 × distance in km)` using an equirectangular approximation at 20 km/h from restaurant `(lat, lng)` to user `(lat, lng)` or city center. Dish ETA adds `prep_minutes`. Search shows independent minima for price and ETA over matching dishes, while a cart uses its slowest item ETA assuming parallel preparation. The simulator derives `ACCEPTED`, `PREPARING`, `OUT_FOR_DELIVERY`, and `DELIVERED` at 15, 30, 60, and 90 seconds after `PLACED`. Cancellation is allowed until `PREPARING`. The browser reconnects to short authenticated SSE streams (`/api/events`) for live order updates.

## Why confirmation lives in code

`preview_order` validates all cart lines, recomputes total, creates a random UUID `confirmation_id`, and stores it on the user document for five minutes. Cart edits, profile changes, and newer previews invalidate it. `place_order` validates both the ID and expiry and re-checks eligibility/budget. Above ₹2,000, the first approval rotates the `confirmation_id` and returns a second confirmation prompt. A successful commit stores an immutable item snapshot and clears `pending` and `lines` together. An external assistant must still ask its user; the bearer token and `confirmation_id` enforce server-side protocol state, not proof of human consent.

## When Genie asks and trade-offs

The planner checks existing cart context before applying a quantity edit; without an item, it asks which dish. A specific request searches, fetches a menu, ranks eligible dishes, edits the cart, and previews. Fresh selections replace the cart unless prefixed with `"add"`; edits target the most recent line, and `"swap"` looks for lower spice. Only an explicit approval phrase for the current preview triggers `place_order`.

- **Deterministic parser vs. external LLM:** Genie’s chat planner uses deterministic Hinglish/Hindi + English parsing (`language.mjs` + `agent.mjs`) for `$0` API cost, sub-second latency, and zero prompt-injection surface, trading off coverage of arbitrary unpredicted paraphrases (for which external MCP clients like Claude/Cursor can connect directly to `/mcp`).
- **One regression caught:** Matching a dish request against restaurant names (`"Biryani for lunch"` in Bengaluru) matched a restaurant name and returned rasmalai; dish-only matching now excludes restaurant names for dish queries.
- **Budget guard vs. ₹2,000 double approval:** Intent #5 (`budget: 400` requesting 10 paneer biryanis) is blocked by `p.budget` before reaching checkout. A separate test (`test.mjs`) with 7 × `D0001` and a ₹4,000 budget verifies both double-approval steps.
