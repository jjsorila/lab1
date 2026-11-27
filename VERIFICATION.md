# Lab 1 verification — 2026-11-27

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
