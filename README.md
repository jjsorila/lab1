# Inventory Portal — Lab 1

A local, read-only game inventory chat portal. React + Vite + Tailwind serves the UI, an Express manager runs an Ollama tool-calling agent, and an Express backend reads PostgreSQL through Sequelize v6.

## First boot

Requires Node **22.12 or newer**, PostgreSQL, and Ollama. All commands below run from the repository root.

1. Run `npm install` (npm workspaces installs all three apps).
2. Copy `.env.example` to `.env` and set your local database credentials. This is the **only** `.env` file. `DATABASE_URL` takes precedence over discrete `DB_*` connection fields; update both if you keep both.
3. Start PostgreSQL. Run `npm run setup:db` once to create `inventory_db` using Sequelize's database interface. It is safe to repeat; the configured user needs permission to create databases. Alternatively provision the database yourself.
4. Start Ollama and run `ollama pull llama3.2:3b` (or install another tool-capable model and set `INVENTORY_MODEL`).
5. Run `npm start`, then open **http://localhost:5173**.

The backend syncs the schema and seeds five fictional sample inventory records on startup. Existing SKU records are never overwritten. Set `SEED_ON_START=false` to disable automatic seeding; `npm run seed` runs it manually. Sample prices and quantities are lab data, not real retail availability.

The development servers bind to loopback. The portal uses Vite's `/api` proxy to the manager; database credentials never enter the frontend bundle. This lab has no authentication and is intended for local use. `npm run build` produces the frontend bundle; serving that build outside Vite requires a reverse proxy from `/api` to the manager.

## Commands

| Command | Purpose |
| --- | --- |
| `npm start` | Run all three apps, with backend workspace + root `.env` watching |
| `npm run setup:db` | Create the configured PostgreSQL database if absent |
| `npm run seed` | Sync tables and insert missing sample SKUs |
| `npm test` | Isolated backend Vitest tests |
| `npm run test:coverage` | Combined backend service coverage, with a 90% threshold on all four metrics |
| `npm run build` | Build React for production |

With the app running, `node --env-file=.env scripts/verify-local.js` checks the live REST contract, name/SKU searches, threshold validation, domain boundaries, and greetings after inventory history. Add `--chat` to exercise thirteen inventory queries and validate SSE ordering, tool execution, deterministic replies, requested fields, and completion. Use `--from=8` with `--chat` for the six focused SKU, price-follow-up, and ranking cases. This is an opt-in live check, not part of the isolated Vitest suite.

Press Ctrl+C to stop. Each workspace also has its own `npm start` script. The root launcher executes Node directly rather than relying on OS-specific shell command syntax.

## Configuration

The root `.env.example` documents ports, connection pooling, model names, and future agent placeholders. Only the inventory agent is active in Lab 1. Change `INVENTORY_MODEL` in `.env`; Node's watchers restart the manager, and `/api/health` reports the new configuration. The browser refreshes health on load, focus, and every 15 seconds. Changes to frontend/proxy ports require restarting `npm start`.

`OLLAMA_DISABLE_THINKING=true` sends `think:false`; set it to false to omit that flag for a model that does not support it. Requests default to a 120-second Ollama timeout and 10-second inventory HTTP timeout. Cancel a pending chat with Stop. Tools are read-only, allow-listed, and limited to two rounds, with a maximum of ten calls per round. Inventory-fact replies without verified tool execution are replaced with a safe fallback; explicitly conversational turns can respond without tools.

The model handles conversation; code supplies inventory facts. Inventory questions use **one tool-selection call at 0.0**, then the existing `shortCircuit` hook formats the tool results directly. There is no second model call to rewrite facts and no free-form factual-prose validator. Conversation uses **0.25**, with no tools. The generic runner retains its optional synthesis path and two-round cap for future agents. Lower temperature improves repeatability but does not guarantee correct selection; tool names and arguments are still validated.

`guardrails.js` routes standalone greetings, thanks, and assistant meta-questions (“who are you?”, “what can you do?”) to Ollama with `allowedTools: []`. These turns use a dedicated conversational prompt and omit prior inventory history, so a previous game does not become a new lookup. No tool schemas are sent; even a fabricated model tool call cannot execute. Model/service failures still use a safe fallback. Messages such as “Hi, how many GAME-GTA6 copies are left?” continue through normal inventory routing.

Unrelated topics and supplier-only questions receive polite boundary replies without model/tool calls. The supplier boundary defaults to `{ allowSuppliers: false }` on the guardrails/query-policy factories and can be disabled for a future agent composition; enabling it alone does not add supplier APIs or tools. The Lab 1 inventory prompt continues to distinguish internal store stock/retail prices from wholesale data.

Specific-item questions expose only the product lookup tool. The formatter answers stock questions with counts/status, price questions with price, and ranking questions with the requested ranking. SKU appears only when requested or needed to distinguish ambiguous matches. A follow-up like “What’s the price?” can identify the product from history, but always retrieves fresh data. Missing products, zero stock, and unavailable live data remain distinct. Repeated identical tool results are displayed once.

## APIs

Backend at `http://localhost:4001`:

| Endpoint | Result |
| --- | --- |
| `GET /api/products?limit=50&after=0` | Catalog page, ascending ID |
| `GET /api/products/search?name=Elden` | Literal, case-insensitive partial name or SKU search |
| `GET /api/products/status/in_stock` | All positive stock, including low stock |
| `GET /api/products/status/low_stock` | Positive stock at or below its per-item threshold |
| `GET /api/products/status/low_stock?threshold=10` | Positive stock at or below the supplied threshold |
| `GET /api/products/status/out_of_stock` | Exactly zero stock |
| `GET /api/products/summary` | Full-catalog totals, rankings, and out-of-stock count |

Catalog and status endpoints accept `limit` (default 50, maximum 100) and `after` (last ID from the preceding page). The manager collects pages so catalog tools do not silently omit records. A 10,000-item tool safety limit raises an explicit error rather than returning a partial result. Search returns at most 100 results; ambiguous partial names prompt clarification. Summary scans bounded keyset pages in one repeatable-read snapshot and computes value in integer cents. Ties in summary rankings resolve to the lowest ID. Comparison tools report ties explicitly and return every pair for 2–10 distinct products.

`get_low_stock_items(threshold?)` uses the low-stock status endpoint. Optional thresholds must be integers from 0 to 2147483647 and are only accepted for `low_stock`; zero-stock games remain out of stock. An override changes the query filter, not a product's stored threshold or its reported stock status. `list_all_inventory()` lists the full catalog; `list_products()` remains a compatibility alias. The remaining tools are `get_product_stock`, `get_inventory_by_status`, `compare_inventory_products`, and `get_inventory_summary`.

`get_product_stock(productName)` and `compare_inventory_products(productNames)` accept game titles, SKUs, or mixed identifiers. Searches use Sequelize `Op.or` with escaped `Op.iLike` patterns on both `name` and `sku`. Exact SKU matches are resolved before ambiguous partial matches. Repeated names prompt one clarification with SKU choices instead of selecting an arbitrary record. A name and SKU resolving to the same product cannot count as two comparison items.

Indexes cover unique SKU, stock, category, price, name, and `(stock, lowStockThreshold)`. B-tree indexes cannot guarantee accelerated arbitrary substring `ILIKE` searches or comparisons between two columns; PostgreSQL may prefer sequential scans, especially for the five-row seed catalog. For a substantially larger catalog, evaluate `pg_trgm` with a migration and production query plans.

Manager at `http://localhost:4002`:

- `GET /api/health`: `{ status, agents: [{ id, name, model }] }`, built from the agent strategies.
- `POST /api/chat`: JSON `{ query, history: [{ role, content }] }`, returns SSE.

SSE events: `status` (backend-provided label), `tool` (executed tool name), `token` (`{ text }` reply chunk), `done` (`{ reply, toolsUsed }`), `error` (`{ message }`). The manager sends keepalive comments while waiting for Ollama and resets status to Ready on completion or error. Reply chunks are delivered after deterministic inventory formatting or a complete conversational response, rather than claiming token-level model streaming.

## Extending the foundation

- `createProductRepository` contains all ORM reads and DTO conversion; `createProductService` validates user-facing lookup inputs.
- `createInventoryClientService` isolates HTTP access; `createInventoryTools` supplies deterministic tool schemas and handlers.
- `createAgentRunnerService` owns the reusable bounded execution loop and optional `shortCircuit(executedToolResults)` hook, invoked after each round and before synthesis.
- `createInventoryAgentService` exposes `{ id, name, model, handleQuery }`. Prompts live separately with ROLE, GUARDRAILS_AND_RULES, and TOOL_ROUTING sections. `createInventoryQueryPolicyService` restricts tools by request type and supplies required status calls, including the caller's threshold, to prevent omissions or model-invented query constraints. Final inventory facts are formatted from verified tool results, so synthesis cannot invent counts or prices.
- Factories accept injected dependencies. Backend unit tests do not require PostgreSQL or Ollama. Frontend tests are intentionally excluded under `CONSTITUTION.md`.

See [Lab 1 PLAN.md](<Lab 1 PLAN.md>) for the current plan, [TEST_PROMPTS.md](TEST_PROMPTS.md) for manual checks, and [VERIFICATION.md](VERIFICATION.md) for recorded results. The light theme remains the current user preference.
