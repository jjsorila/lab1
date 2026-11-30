# Lab 1 verification

## Approved simple conversation / factual rendering approach — 2026-11-30

- Updated `Lab 1 PLAN.md` with the reviewed approach: the model handles natural conversation and inventory tool selection; application code supplies inventory facts. The light frontend remains unchanged.
- Removed `selectInventoryReply` and its regex checks on model-written factual prose. The inventory strategy now uses the existing runner short-circuit hook to render validated tool results before synthesis, with no second model call to rewrite inventory facts. The generic runner and its optional two-pass path remain available for future agents.
- Replies include only requested fields. Stock, price, SKU, price-only comparisons, totals, and rankings have focused responses. SKU is omitted by default and included when requested or needed for ambiguous-match choices. Repeated identical results are displayed once.
- Ambiguous identical product names now prompt one clarification with SKU choices; an exact SKU still resolves its unique record. Missing records, zero stock, and unavailable data remain distinct. History identifies a follow-up's product, but fresh tools supply the answer's current values.
- Backend suite: **63 tests passed** in 11 files, with **100% statements, 99.32% branches, 100% functions, and 100% lines** in the measured service scope. An integration-style unit test verifies one selection call per inventory request, ignores invented selection-pass prose, and retrieves a changed price for a follow-up. `git diff --check` passed.
- Live REST, SKU search, threshold, and boundary checks passed. Four model-written conversational turns remained tool-free after inventory history.
- Six focused live inventory cases passed with `shortCircuited: true`: SKU stock lookup (no price/SKU dump), SKU-based comparison, price follow-up with deliberately stale price history, SKU-only lookup, price-only comparison, and cheapest-item ranking. The follow-up returned the actual $69.99 price rather than the $0.01 in history. Stock remained 3 copies for GTA 6; the cheapest item remained Rainbow Six at $29.99.
- Temporary verification servers were stopped. No frontend tests, cloud deployment, or GitHub push were performed for this revision.

## Natural conversation and split temperatures — 2026-11-30

- Applied the latest plan revision. Greetings, thanks, and assistant identity/capability questions now go to Ollama with `allowedTools: []`, a dedicated conversational prompt, and no prior inventory history. Normal replies are model-written; safe fallback text is reserved for invalid/empty model responses or service failures.
- Tool-selection requests use temperature **0.0**. Final-reply and conversational requests use **0.25**. Normal inventory turns use one selection and one synthesis call. Reply-pass tool arguments are never executed; if more data is requested, selection repeats at 0.0 within the existing two-round cap. The reusable short-circuit hook still runs before synthesis.
- Supplier boundary checks default to `{ allowSuppliers: false }` and can be disabled through the injected factories for future agent compositions. Lab 1 still exposes only internal inventory tools and keeps store/wholesale data separate.
- Natural single-item wording is retained when its identity, SKU, count, currency price, and stock status agree with the tool result and it contains no additional numeric values. Invalid wording, missing products, and aggregate comparisons/listings use deterministic formatting. This validates key inventory fields; lower temperature alone is not a guarantee against model mistakes.
- Backend suite: **60 tests passed** in 11 files; **100% statements, 99.28% branches, 100% functions, and 100% lines** across measured services. Tests include fabricated tool calls during conversation, independent allow-list enforcement, per-pass temperatures, reply-pass argument rejection, short-circuit behavior, supplier configuration, and incorrect factual replies. `git diff --check` passed.
- Live REST, SKU search, threshold validation, and boundary checks passed. Four real conversational turns (`hi`, `thanks`, `who are you?`, `what can you do?`) returned model-written replies without tools or prior SKU facts. The final shorter prompt was additionally checked with thanks and identity questions.
- Live SKU lookup and SKU comparison passed with the existing database: GTA 6 at 3 units / $69.99; Elden Ring higher stock by 22 units and lower price by $10. Lookup and comparison took approximately 32 and 20 seconds on the existing CPU-backed model.
- The light frontend was untouched and frontend tests were skipped. Temporary verification servers were stopped. No GitHub push was performed.

## SKU search and greeting revision — 2026-11-30

- Applied the latest plan changes: case-insensitive, escaped name-or-SKU searches via Sequelize `Op.or` / `Op.iLike`; exact SKU resolution in inventory tools; SKU and mixed-identifier comparisons; and rejection of two identifiers for the same product.
- `guardrails.js` now intercepts standalone greetings and thanks before Ollama with `allowedTools: []`. Domain checks and tool scoping are accessed through guardrails while reusing the existing injected inventory query policy. Substantive inventory questions prefixed with a greeting still proceed to their tool.
- Backend verification: **53 tests passed** in 11 files, with **100% statements, branches, functions, and lines** across the measured service scope. `git diff --check` passed.
- Live checks: all five seeded SKUs resolved through case-insensitive search; existing REST, threshold, and domain checks passed; seven greetings/thanks with prior SKU history returned direct replies without tools or an active model event.
- Real Ollama checks passed for `Check stock for GAME-GTA6` (3 units, $69.99, In Stock / Low Stock) and `Compare GAME-GTA6 and GAME-ELDEN` (Elden Ring higher stock by 22 units and lower price by $10). Live response times were approximately 39 and 25 seconds.
- The light theme was retained. No frontend tests or changes were needed. Temporary verification servers were stopped; no GitHub push was performed.

## Plan revision — 2026-11-30

Applied the revised `Lab 1 PLAN.md`, preserving the user's renamed plan file and confirmed light-theme preference. No frontend source changes or deep frontend checks were needed for this revision.

- Added `list_all_inventory` and `get_low_stock_items(threshold?)`; retained `list_products` as an alias. Threshold filtering runs in the repository via the existing low-stock endpoint, validates integer bounds, excludes zero stock, and preserves each item's configured stock status.
- Added request-scoped tool allow-lists, explicit unrelated-topic and supplier boundaries, caller-controlled required status calls, and protection against model overrides of the requested threshold.
- Updated the role/prompt sections and temperature to 0.05. Simple lookup replies now use one sentence with SKU, count, price, and explicit status. Missing products are explicitly not found in the inventory database; unavailable or incomplete live data returns an unavailable-data reply without presenting partial facts.
- `npm run test:coverage`: **47 tests passed** across 11 backend test files; **100% statements, branches, functions, and lines** in the measured service scope.
- Live REST checks passed for catalog, existing statuses, threshold 20, invalid threshold/status combinations, and prompt validation. Weather and supplier-stock questions were declined without any tool calls.
- Seven real Ollama chat cases passed: simple GTA 6 lookup; low-stock override 20 (including Hogwarts Legacy at 12 units while retaining In Stock status); combined low/out-of-stock; comparison; summary; missing Minecraft; and full catalog. SSE completion, tools, reply chunks, and Ready status were checked. Existing database values remained 45 units / $2459.55.
- Temporary backend and manager verification servers were closed afterward. No GitHub push was performed for this revision.

## Initial implementation — 2026-11-27

**GATE: OPEN 22 (rounds used up).** The frontend design skill's marketing-layout checks remain open; the requested application layout is retained. Functional verification passed. No design findings were waived or hidden.

## Functional results

| Check | Result |
| --- | --- |
| `npm run test:coverage` | 36 tests passed in 10 backend test files |
| Combined service coverage | Statements 100%; branches 99.52%; functions 100%; lines 100% |
| `npm run build` | Passed; Vite 8.4.0, main JS approximately 391 kB / 120 kB gzip |
| Dependency audit | Zero vulnerabilities after overriding Sequelize's UUID dependency to patched CommonJS-compatible v11 |
| `npm start` | All three workspaces started on 4001, 4002, and 5173 |
| Database provisioning | `inventory_db` already existed; setup safely recognized it |
| Schema/indexes | Confirmed primary key, unique SKU, stock, category, price, name, and stock/threshold indexes |
| Idempotent seeding | Two repeated seeds preserved every existing row, including stock, prices, and timestamps |
| Root `.env` reload | Switched the model to another installed model, observed live health update, restored the original model |
| REST contract | Catalog, all three statuses, literal wildcard search, summary, invalid status and input validation passed |
| SSE contract | Active status, tool notifications, reply chunks, done, and final Ready status validated against live Ollama |
| Service failure | Unreachable Ollama produced an actionable SSE error followed by Ready, using an isolated ephemeral manager |
| Frontend configuration | Source and build contain no hardcoded agent/model names or database credentials; only one root `.env` exists |

The database already contained the five sample SKUs, with **Elden Ring at 25 units**. Seeding correctly preserved that value rather than replacing it with the sample's 24. Live totals were **45 units / $2,459.55**, rather than the fresh-seed totals in `TEST_PROMPTS.md`.

Five live chat checks passed using `llama3.2:3b` on the existing CPU-backed Ollama instance:

| Query | Verified result |
| --- | --- |
| Out of stock or low stock | Call of Duty: 0, Out of Stock; GTA 6: 3, Low Stock; Rainbow Six: 5, Low Stock |
| Compare GTA 6 and Elden Ring | Elden Ring higher stock by 22 units and lower price by $10.00 |
| Inventory summary | 5 products, 45 units, $2459.55 value, one out of stock; correct rankings |
| Minecraft lookup | Explicitly absent from the internal catalog |
| Full catalog | All five records, exact prices and stock statuses |

Observed end-to-end response times ranged from approximately 6–44 seconds. The initial model omitted one status in a combined question; the implementation now supplies both required status calls and renders inventory facts from verified tool results. The reusable runner still supports model synthesis and its optional short-circuit hook.

## Browser and design checks

The portal was inspected through the frontend skill's headless-browser scripts. A development-only Vite/plugin version conflict was found and fixed by aligning Vite versions. React refresh subsequently returned HTTP 200. The visible input label, muted-text contrast, and input/counter overlap were corrected. Final screenshots are retained locally in ignored `shots/`.

Final screenshots were reviewed at 1440, 1024, 768, and 390 pixels. The UI renders correctly at each size, with horizontally scrollable quick queries on mobile. The development-mode performance run passed layout-shift and paint checks but flagged unbundled development JavaScript size. Further production performance testing was stopped at the user's request; no production performance pass is claimed. Task-owned servers and browser checks were closed as requested.

The remaining gate findings reflect the specified 960px, one-screen chat application being checked as a marketing site:

| Open check | Affected target(s) / reason retained |
| --- | --- |
| `hero-fill` | Conversation feed shares the viewport with header and composer as requested |
| `nav` | Application header has no marketing section navigation |
| `no-visual` | Empty conversation has no marketing photograph, effect, or product mockup |
| `cta` | Send is in the composer rather than a hero/header CTA |
| `heading-scale` | Compact app title and larger empty-state heading use application visual hierarchy |
| `empty-area` | Empty feed reserves space for the upcoming conversation |
| `moment-none` | No scroll-driven marketing animation in the chat application |
| `hero-screen` (2) | Header and feed each occupy part of the single application viewport |
| `section-height` | Composer panel is intentionally shorter than a full screen |
| `one-section` (2) | Header, feed, and composer are visible together; header is inside the app's main container |
| `container-edges` (6) | Header, feed, bottom panel, React root, brand title, and input follow the fixed 960px app shell and icon/composer alignment rather than marketing section grids |
| `edge-left` (2) | Header title and subtitle are indented beside the app icon |
| `screen-short` | Feed fills the space remaining between header and composer |
| `hero-fold` | Feed starts below the 68px app header |

Ten nonblocking warnings were retained: static-build `/api/health` 404 when the checker serves the build without the API proxy; two compact header-spacing warnings; quick-prompt button wording from the brief; absence of repeated marketing CTAs; the intentional system-font fallback when Inter is unavailable; no public social-sharing metadata for a local app; disabled empty Send button; feed content density; and empty-feed space on mobile. The live development proxy successfully serves health. No photographs, stand-in assets, invented branding, or assumed business facts were introduced. Voice: concise operational language for store staff; charcoal/green styling follows the requested dark chat layout. No full-screen marketing hero, dealt palette, or animated marketing section was added because those conflict with the explicit app wireframe.

## Limits and operation

- Frontend unit tests and coverage are intentionally excluded. Screenshot review does not exhaustively verify keyboard, screen-reader, cancellation, or long multi-turn UI behavior; `TEST_PROMPTS.md` lists the manual checks.
- SSE carries status, tool notifications, and reply chunks. Ollama tool messages are buffered; chunks are sent after synthesis and deterministic formatting, not streamed directly from the model.
- SQL uses Sequelize only. A B-tree does not guarantee acceleration of arbitrary substring searches or cross-column threshold comparisons; see README for scaling considerations.
- The exact native watch flags required by the constitution were retained. On this Windows/Node setup, watching root `.env` also caused restarts for some unrelated root-directory artifacts. Watch behavior and model reload were verified; stable non-watching instances were used for the longer live/browser checks.
- Local-only scope was confirmed by the user. No GitHub push or cloud deployment was performed, and no credentials were placed in tracked templates or frontend code.
