# Architecture and walkthrough

## Request paths

- A remote MCP client posts to /mcp. Express authenticates the bearer, creates a stateless SDK transport and registers the eight Zod input and output schemas in commerce.mjs.
- The browser posts to /api/chat. agent.mjs selects the same tool handlers in process and records calls. The server commits before streaming trace entries and reply words as NDJSON. The words come from templates. The client renders supplied data with textContent.
- REST callers post JSON directly to /api/{tool_name}. All three paths start with the authenticated user document. Tool arguments cannot select an owner.

## State and isolation

The seed JSON joins dishes to restaurants through restaurant_id. A private document per account contains profile, dish ID to quantity map, pending approval, order snapshots, password verifier for registered users and a session digest. Guest keys are random. Registered keys derive from normalized email. Passwords use scrypt with a random salt. Tokens include a 256-bit random secret and expire after seven days.

Storage uses private Blob reads without cache and conditional writes against the version read. Creation forbids overwrite. Two competing checkouts cannot both save the same document version. A conflict requires a refresh. Locally the single Node process compares file digests before synchronous replacement. This design favors small order histories. Large histories would warrant a separate orders table and transactional writes.

## Eligibility and timing

The code treats is_open as authoritative. City equality defines serviceability. Restaurants and dishes pass profile checks before ranking. Extra search restrictions can narrow results. Jain requires vegetarian and jain_friendly. Eggetarian permits egg and veg. Allergy checks combine seed tags, aliases and a few ingredient names. Restaurant descriptions never enter responses or planner input.

Travel minutes are ceil(3 × distance in km), using a local equirectangular approximation at 20 km/h. Delivery coordinates are lat/lng or city center. Street text is stored without geocoding. Dish ETA adds prep_minutes. Search shows independent minima for price and ETA over matching dishes. A cart uses its slowest ETA assuming parallel preparation and delivery. The simulator derives ACCEPTED, PREPARING, OUT_FOR_DELIVERY and DELIVERED at 15, 30, 60 and 90 seconds after PLACED. Cancellation is possible until PREPARING. The browser reconnects to short authenticated SSE streams for the latest order. Simulated time is accelerated relative to menu estimates.

## Why confirmation lives in code

A preview validates all lines, recomputes total, creates a random UUID and stores it on the user for five minutes. Cart edits, profile changes and a newer preview invalidate it. Checkout compares the ID and expiry and repeats validation. Above ₹2,000 the first approval rotates the ID and returns a second question. A successful commit stores an immutable item snapshot and clears the pending ID and cart together. An external assistant must actually ask its user. A bearer token and ID establish protocol state, not proof of human consent.

## When Genie asks

The planner checks existing cart context before applying a quantity edit. Without an item it asks which dish. A specific request searches, fetches a menu, ranks eligible dishes, edits the cart and previews. A fresh selection replaces the cart unless requested with “add”. Edits target the most recent line. A swap looks for lower spice. No match prompts an alternative. Only an explicit approval phrase for the current chat preview triggers place_order.

One regression came from matching a dish request against restaurant names. “Biryani for lunch” in Bengaluru returned rasmalai because the shop name matched. Dish-only matching now excludes restaurant names for specific dish requests. The test checks a refusal there. The same availability problem remains visible as a miss on sample #15. The solution keeps city and budget limits intact. Test #5 is another useful tradeoff to discuss. The budget check prevents creating the expensive cart at all. A separate test with seven D0001 portions and a ₹4,000 budget exercises both approval steps.
