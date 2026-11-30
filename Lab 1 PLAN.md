# Inventory Portal (Tool Use Pattern & Extensible Foundation) — Lab 1 Implementation Plan

> **Governance:** Strictly adheres to `CONSTITUTION.md` (Single root `.env`, Git portability across machines, Sequelize ORM, fast indexed DB lookups, idempotent startup seeding, deterministic tools, model-agnostic `.env` configuration, and backend-only Vitest coverage).

## 1. Architecture Overview (Single-Agent Foundation)

Lab 1 establishes the extensible foundation for the **Video Game Retail & Inventory Portal**. A single **Inventory Agent (SLM)** acts as the Inventory Manager assistant, answering questions about product stock, pricing, availability, status filtering, comparisons, and summaries using **only** the provided deterministic tools and their returned data backed by PostgreSQL (`inventory_db`) via **Sequelize ORM**.

```text
+-------------------------------------------------------+
|  User                                                 |
|  "Which games are out of stock or low stock?"         |
+-------------------------------------------------------+
                            |
                            v
+-------------------------------------------------------+
|  Inventory Web Portal (inventory-fe :5173)            |
|  - Zero hardcoded agent/model names                   |
|  - Reads live root .env config + SSE status badge     |
+-------------------------------------------------------+
                            | GET /api/health & POST /api/chat (SSE)
                            v
+-------------------------------------------------------+
|  OLLAMA MIDDLE TIER (inventory-manager :4002)         |
|  (node --watch --watch-path=. --watch-path=../.env    |
|        --env-file=../.env src/server.js)              |
|                                                       |
|          +---------------------------------+          |
|          |   Inventory Agent (SLM)         |          |
|          | [ process.env.INVENTORY_MODEL ] |          |
|          +----------------+----------------+          |
|                           |                           |
|                           v                           |
|          +---------------------------------+          |
|          |  agentRunner.js + guardrails.js |          |
|          +----------------+----------------+          |
+---------------------------|---------------------------+
                            | GET /api/products*
                            v
                  +--------------------+
                  | Inventory-BE (:4001|
                  |   Sequelize ORM    |
                  +---------+----------+
                            |
                            v
                  +--------------------+
                  |     PostgreSQL     |
                  |   (inventory_db)   |
                  +--------------------+
```

### Model Strategy & Split-Temperature Sweet Spot (Swappable via Root `.env`)
* **Inventory Agent:** Configured via **`INVENTORY_MODEL`** in the root `./.env` (default: **`llama3.2:3b`**, ~2.0 GB).
* **Split Temperature (`agentRunner.js`):**
  * **Pass 1 — Tool Selection (`temperature: 0.0`):** Keeps tool names and arguments strictly deterministic so small local models select the right tool and parameters reliably.
  * **Pass 2 — Final Reply & Conversational Chat (`temperature: 0.25`):** Low enough to prevent hallucinated numbers when tool data is in context, while giving the assistant natural phrasing variety so it feels like a real assistant rather than a canned script.
* **Model Swapping:** Swap `INVENTORY_MODEL` to any tool-capable Ollama model (`llama3.1:8b`, `qwen2.5:3b`, `qwen3:1.7b`, `phi4-mini`, etc.) in root `.env` with zero code changes. `ollamaService.js` passes `think: false` when `OLLAMA_DISABLE_THINKING=true` so reasoning models stay fast.

---

## 2. Extensible Design Patterns (Built for Lab 2, Lab 3 & Beyond)

* **Repository Pattern (`inventory-be/src/repositories/productRepository.js`):** Encapsulates all Sequelize ORM queries (`findAll`, `findOne`, `Op.or`, `Op.iLike`, `Op.gt`, `Op.eq`, `Op.lte`), matches product searches by **both `name` and `sku`**, applies explicit column projections and query limits, and casts PostgreSQL `DECIMAL(10,2)` price strings to `Number(product.price)` before returning plain DTOs.
* **Template Method (`inventory-manager/src/services/agentRunner.js`):** Centralizes the two-pass Ollama tool-calling loop with split temperatures (`toolTemperature = 0.0`, `replyTemperature = 0.25`), tool allow-list validation (including `allowedTools: []` for tool-free conversational turns), iteration caps (`MAX_TOOL_ROUNDS = 2`), and an optional **`shortCircuit(toolResults)`** hook:
  ```js
  // Inside agentRunner.js after executing Pass 1 tools:
  if (typeof shortCircuit === 'function') {
    const fallbackReply = shortCircuit(executedToolResults);
    if (fallbackReply) {
      return { reply: fallbackReply, toolsUsed, shortCircuited: true };
    }
  }
  ```
  Adding this optional hook in Lab 1 guarantees that Lab 3's `faqAgentService.js` (and any future agent) can short-circuit before Pass 2 while reusing `agentRunner.js` **100% unchanged**.
* **Strategy Pattern (`inventoryAgentService.js`):** Exposes `{ id: 'inventory_agent', name: 'Inventory Agent', model: process.env.INVENTORY_MODEL, handleQuery(query, history, { onStatus }) }` so Lab 2's Router can invoke it polymorphically and stream its live `name` + `model` badge automatically.
* **Factory Pattern with DI (`create*Service(deps)`):** Every service accepts injected dependencies (`ollamaService`, `inventoryClient`, `productRepository`, `model`) for isolated Vitest unit tests.
* **Prompt Builder Pattern (`inventoryAgent/prompt.js`):** Exports `buildInventorySystemPrompt()` with clearly separated `ROLE`, `GUARDRAILS_AND_RULES`, and `TOOL_ROUTING` sections.

---

## 3. Sequelize ORM Layer, Fast DB Lookups, Idempotent Seeding & Deterministic Tools

To prevent small local models from doing mental math on raw JSON arrays and keep database reads fast, all filtering, comparisons, and aggregations are computed deterministically using indexed Sequelize queries and JavaScript helpers.

### Database Schema & Fast Lookup Optimizations (`inventory-be/src/models/Product.js` & `src/config/database.js`)
* **Table:** `products` (`id`, `sku` unique, `name`, `category`, `price` `DECIMAL(10,2)`, `stock` `INTEGER`, `lowStockThreshold` `INTEGER`, timestamps).
* **Targeted Indexes:**
  * Unique index on `sku` for $O(\log N)$ SKU lookups.
  * B-tree indexes on `stock` (`idx_products_stock`), `category` (`idx_products_category`), and `price` (`idx_products_price`) plus a composite index on `(stock, lowStockThreshold)` (`idx_products_stock_threshold`) to accelerate stock status filtering, comparisons, and summary scans.
* **Connection Pooling & Lean Reads:**
  * `src/config/database.js` configures Sequelize `pool` (`max: DB_POOL_MAX || 10`, `min: DB_POOL_MIN || 2`, `acquire: DB_POOL_ACQUIRE || 30000`, `idle: DB_POOL_IDLE || 10000`) from root `.env`.
  * `productRepository.js` selects explicit `attributes` (`['id', 'sku', 'name', 'category', 'price', 'stock', 'lowStockThreshold']`), uses `raw: true` for read-only lookups/summaries, enforces a bounded `limit` on catalog/search queries, and casts `price: Number(row.price)` before returning DTOs.

### Idempotent Seed & Automatic Startup Seeding (`src/seeders/seedProducts.js` & `src/server.js`)
* **Automatic seeding runs on `npm start` when enabled (`SEED_ON_START=true` by default):**
  1. During `inventory-be` startup, Sequelize connects to PostgreSQL and runs `sequelize.sync()` to ensure the `products` table and indexes exist.
  2. When `SEED_ON_START !== 'false'`, `inventory-be` runs the idempotent seed helper (`seedProducts()`), which uses `findOrCreate` / `upsert` keyed by unique `sku` so:
     * A **brand-new database** on a cloned machine (e.g., work laptop) is automatically populated with the sample games on first `npm start`—covering in-stock, low-stock (`stock <= lowStockThreshold`), and out-of-stock (`stock === 0`) records (*GTA 6*, *Elden Ring*, *Hogwarts Legacy*, *Rainbow Six*, and *Call of Duty*).
     * **Subsequent restarts** never create duplicate rows or clobber stock/price edits already present in the database.
  3. A manual CLI script (`npm run seed`, using `--env-file=../.env`) is also available to run or re-run seeding on demand.

### REST Endpoints (`inventory-be` :4001)
* `GET /api/products` — Bounded, indexed product catalog.
* `GET /api/products/search?name=...` — Case-insensitive partial lookup matching **either `name` or `sku`** (`Op.or` with `Op.iLike`) with bounded results so both game titles (`"GTA 6"`) and SKUs (`"GAME-GTA6"`) resolve reliably in lookups and comparisons.
* `GET /api/products/status/:status` — Deterministic Sequelize filtering for `in_stock` (`stock > 0`), `low_stock` (`stock > 0` and `stock <= lowStockThreshold`), and `out_of_stock` (`stock = 0`).
* `GET /api/products/summary` — Pre-computed `totalProducts`, `totalUnits`, `totalInventoryValue` (rounded to 2 decimals via `Number`), `highestStockItem`, `lowestStockItem`, `mostExpensiveItem`, `cheapestItem`, and `outOfStockCount`.

### Inventory Agent Tools (`inventory-manager/src/tools/inventoryTools.js`)
1. **`get_product_stock(productName)`** — Specific product lookup (accepting either game name or SKU) returning SKU, stock count, unit price, and In Stock / Low Stock / Out of Stock status.
2. **`list_all_inventory()`** (backed by `GET /api/products`, aliased/paired with `list_products` as needed) — Lists every item in the internal catalog with SKU, stock levels, and prices.
3. **`get_low_stock_items(threshold?)`** (backed by `GET /api/products/status/low_stock`, supporting optional `threshold` override) — Returns positive-stock low-stock items (`stock > 0` and `stock <= lowStockThreshold`, or `stock <= threshold` when overridden); out-of-stock items remain separate.
4. **`get_inventory_by_status(status)`** — Filters items by `'in_stock' | 'low_stock' | 'out_of_stock'`.
5. **`compare_inventory_products(productNames)`** — Compares 2+ products side-by-side (resolving either product names or SKUs such as `GAME-GTA6` / `GAME-ELDEN`) with pre-computed `higherStock`, `lowerPrice`, `stockDifference`, and `priceDifference`.
6. **`get_inventory_summary()`** — Returns pre-computed totals, rankings (highest/lowest stock, most/least expensive), and out-of-stock counts.

---

## 4. Rules & Guardrails (Deterministic Data, Natural Conversation)

### System Role & Guardrails (`inventoryAgent/prompt.js`)
You are the Inventory Manager assistant for a video game store. Answer questions about internal store stock, pricing, and availability using **ONLY** the provided tools and their returned data, while speaking in a natural, helpful tone.

#### Guardrails & Rules
1. **Tool-First Grounding (Inventory Queries Only):** Call a tool only when the user asks about product stock, prices, availability, comparisons, or summaries—never guess, estimate, or answer inventory facts from memory. For greetings, thanks, or questions about who you are and what you can help with, reply naturally and concisely without calling any tools.
2. **Domain & Supplier Boundaries:** Only answer inventory-related questions and basic assistant/greeting interactions; for unrelated topics (such as trivia, weather, coding, or history), politely decline without calling any tools. Internal store inventory reflects store stock and store prices only—never treat store records as supplier stock or wholesale availability.
3. **Specific Item Lookup (No Unrequested Catalog Dump):** When asked about a specific item, query that item first and explicitly state whether it is **not found in the inventory database**, **Out of Stock (0 units)**, or **in stock**. Do not silently substitute a list of other products or catalog items.
4. **Pre-Computed Values & Error Handling:** Do not perform mental math or recalculate metrics. Report pre-computed fields returned by tools (such as `higherStock`, `lowerPrice`, `totalUnits`, or `highestStockItem`) as provided. If a tool fails, times out, or lacks data, state that live inventory data is unavailable rather than guessing.
5. **Natural, Concise Formatting:** Never output raw JSON. Keep responses natural, concise, and strictly factual—using plain, conversational prose for simple lookups and greetings, and a short lead-in with a compact list only when comparing or ranking multiple items. Include key details (item name, SKU, stock count, unit price, and In Stock / Low Stock / Out of Stock status) clearly without robotic repetition.

#### Tool Routing
* **Specific product lookup:** Call `get_product_stock` with the product name or SKU.
* **Full inventory listing:** Call `list_all_inventory` when asked for all available products or everything in inventory.
* **Low-stock items:** Call `get_low_stock_items` (with `threshold` if provided) when asked about low-stock items.
* **Status / comparison / summary queries:** Call `get_inventory_by_status`, `compare_inventory_products`, or `get_inventory_summary` respectively as required by the query.

### Code-Level Guardrails (`src/services/guardrails.js` & `agentRunner.js`)
* **Input & History Guardrail (`guardrails.js`):** Trims whitespace, strips control characters, rejects empty prompts, caps input length at `1000` characters, and trims conversation `history` to the last `8` valid messages (`MAX_HISTORY_MESSAGES = 8`) to keep 3B context windows fast and focused.
* **Natural Conversational Mode, Boundaries & Tool Scoping (`guardrails.js`):**
  * **Tool-Free Conversational Turns (`allowedTools: []`):** Instead of returning a hardcoded, robotic canned string for greetings, thanks, or assistant meta-questions (e.g., `"hi"`, `"hello"`, `"thanks"`, `"who are you?"`, `"what can you do?"`), `guardrails.js` routes those turns to Ollama with **`allowedTools: []`** and `replyTemperature: 0.25`. This lets the model respond naturally in its own words while making it impossible to fire spurious tool calls (such as `get_product_stock("assistant")` or grabbing a prior game from chat history).
  * **Domain & Supplier Boundary Checks:** Returns a polite boundary response without calling tools for clearly unrelated topics or supplier-only queries in Lab 1 (configurable via `{ allowSuppliers: false }` so Labs 2 and 3 can enable supplier/FAQ routing cleanly).
  * **Per-Request Tool Allow-List Scoping:** Narrows the allow-list when appropriate—specific item lookups restrict to `get_product_stock`, full-catalog tools require a listing request, and explicit status/low-stock requests pass through any caller-specified threshold.
* **Execution Guardrail (`agentRunner.js`):** Runs Pass 1 tool selection at `temperature: 0.0` and Pass 2 / conversational replies at `temperature: 0.25`, enforces `MAX_TOOL_ROUNDS = 2`, validates every tool name against the agent's allow-list, and supports the optional `shortCircuit(toolResults)` hook before Pass 2.
* **Not-Found & Error Grounding:** Returns a structured `{ found: false, message }` payload when a product is absent so the model states clearly that the item is **not found in the inventory database**, and surfaces unavailable-data responses cleanly when a tool fails or times out.

---

## 5. Frontend Layout Wireframe & Dynamic Status Contract (`inventory-fe` :5173)

Built with React + Vite + Tailwind CSS in a clean, centered light-mode chat layout. **No agent names or model names are ever hardcoded in `inventory-fe`**—the header badge is 100% backend-driven so changing root `.env` reflects immediately and Labs 2 & 3 work with zero badge rewrites.

### Frontend Color Palette

Use a light palette throughout the frontend, including the browser theme color and favicon. This replaces the previous dark palette at the user's request:

| Color | Role | Usage |
| :--- | :--- | :--- |
| **Off-white `#F4F7FB` / white `#FFFFFF`** | Base backgrounds | Off-white page surrounding the white app shell, header, and composer |
| **Dark slate `#243247` / muted slate `#607086`** | Text | Dark headings and message text; muted labels, subtitles, and placeholders |
| **Blue `#3563B5` / deeper blue `#284D91`** | Actions and accents | Send button, app icon, active status indicator, links, focus rings, and button hover states; white text on solid blue buttons |
| **Soft blue `#EAF1FC` / near-white `#F8FAFD`** | Message and control surfaces | Soft blue user messages; near-white assistant messages, input, and quick-prompt surfaces |
| **Blue-gray `#DEE5EF`** | Borders | App edges, panel separators, inputs, message bubbles, and tool traces |
| **Muted green `#2F7B65` / dark red `#A33C45`** | Status and errors | Ready status indicator; error text on pale red `#FFF4F4` with border `#E6BFC3` |

Define the palette as shared semantic CSS variables in `inventory-fe/src/styles.css` and use `color-scheme: light` for native controls. Use dark text on light surfaces and white text on blue primary actions. Keep status labels explicit so color is not the only indication of state.

### Dynamic Root `.env` Reflection & SSE Status Protocol
1. **Verified Live Root `.env` Auto-Reload (`inventory-manager` & `inventory-be`):**
   * Start `inventory-manager` with:
     ```bash
     node --watch --watch-path=. --watch-path=../.env --env-file=../.env src/server.js
     ```
     Passing `--watch-path=../.env` guarantees Node restarts `inventory-manager` immediately whenever root `./.env` is edited and saved.
   * Expose **`GET /api/health`** returning the live model configuration directly from `process.env`:
     ```json
     {
       "status": "ok",
       "agents": [
         { "id": "inventory_agent", "name": "Inventory Agent", "model": "llama3.2:3b" }
       ]
     }
     ```
   * `inventory-fe` fetches `/api/health` on load (and on window focus) so any root `.env` model change is immediately visible in the UI without rebuilding the frontend.
2. **Real-Time SSE `status` Events (`POST /api/chat`):**
   * Before invoking any agent, `managerController.js` emits a structured SSE `status` event formatted as **`"{Agent Name} - {Model}"`**:
     ```text
     event: status
     data: {"state":"active","agent":"Inventory Agent","model":"llama3.2:3b","label":"Inventory Agent - llama3.2:3b"}
     ```
   * When the response completes, the server emits:
     ```text
     event: status
     data: {"state":"ready","agent":null,"model":null,"label":"Ready"}
     ```
   * **Forward Compatibility (Labs 2, 3 & Future Labs):** Because `inventory-fe` simply renders `event.label`, Lab 2 will automatically display single-agent and combined parallel labels (`"Inventory Agent + Supplier Agent - llama3.2:3b"`), and Lab 3 will automatically show `"FAQ Agent - {FAQ_MODEL}"` with **zero frontend status-badge changes**.

### Layout Wireframe with Measurements

```text
|<------------------------ max-width: 960px (100% on mobile) ------------------------>|
+-------------------------------------------------------------------------------------+  ---
| [Icon 32px]  Inventory Portal                           (o) {Agent} - {Model}       |   | 68px
|              Game Store Stock Assistant                 [Dynamic SSE Status Badge]  |   | Header
+-------------------------------------------------------------------------------------+  ---
|                                                                                     |   |
|  [User Bubble - align right, max-w: 72%, padding: 12px 16px, radius: 16px]          |   |
|                                      +-------------------------------------------+  |   |
|                                      | Which games are out of stock or low stock?|  |   |
|                                      +-------------------------------------------+  |   | flex: 1
|  [Assistant Bubble - align left, max-w: 78%, padding: 14px 18px, radius: 16px]      |   | Message
|  +-------------------------------------------------------------------+              |   | Feed
|  | Call of Duty (SKU: GAME-COD) is Out of Stock (0 units, $69.99),   |              |   | (scroll)
|  | while GTA 6 (SKU: GAME-GTA6) is In Stock with 3 low-stock units at  |              |   | gap: 16px
|  | $69.99.                                                           |              |   | pad: 20px
|  |                                                                   |              |   |
|  | [tool: get_inventory_by_status]   <-- Pill: h-22px, text-11px     |              |   |
|  +-------------------------------------------------------------------+              |   |
|                                                                                     |   |
+-------------------------------------------------------------------------------------+  ---
| [Show all stock]  [Out of stock items]  [Compare GTA 6 & Elden Ring]  [Summary]     |   | 48px
| <-- Quick Prompt Chips: h-30px, gap-8px, overflow-x-auto, pad: 8px 20px -->         |   | Chips Bar
+-------------------------------------------------------------------------------------+  ---
| +------------------------------------------------------------------+ +------------+ |   | 76px
| | Ask about game stock, prices, or comparisons... (h: 44px)        | | Send (88px)| |   | Composer
| +------------------------------------------------------------------+ +------------+ |   | pad: 16px
+-------------------------------------------------------------------------------------+  ---
```

### UI Measurement & Design Spec (For Web Designer)

| Region / Component | Dimensions & Spacing | Styling & Behavior |
| :--- | :--- | :--- |
| **App Shell** | `100dvh` height, `max-width: 960px` centered (`margin: 0 auto`) | Flex column; `border-x` on desktop (`>= 960px`), full-bleed on mobile (`< 768px`) |
| **Header Bar** | `height: 68px`, `padding: 0 20px`, `gap: 12px` | Sticky top; displays title on left and **dynamic SSE status badge** on right (`Ready` with muted green `#2F7B65` dot when idle; pulsing blue `#3563B5` dot with `"{Agent} - {Model}"` from SSE while processing; tooltip/subtext shows live `.env` models from `GET /api/health`) |
| **Message Feed** | `flex: 1`, `overflow-y: auto`, `padding: 20px`, `gap: 16px` | Auto-scrolls to newest message; smooth streaming text updates |
| **User / Assistant Bubbles** | User `max-w: 72%`, Assistant `max-w: 78%`, `border-radius: 16px` | `14px` body font (`line-height: 1.5`); tool trace pills (`height: 22px`, `font-size: 11px`, `border-radius: 9999px`) sit `8px` below assistant text |
| **Quick Prompts Bar** | `height: 48px`, `padding: 8px 20px`, `gap: 8px` | Horizontal scrollable row of clickable chip buttons (`height: 30px`, `padding: 0 12px`, `font-size: 12px`) |
| **Input Composer** | `height: 76px`, `padding: 16px 20px`, `gap: 10px` | Input `flex: 1`, `height: 44px`, `border-radius: 10px`; Send button `width: 88px`, `height: 44px`, disabled while streaming |

---

## 6. Directory Structure & Machine Transfer Workflow (Lab 1)

```text
inventory-tool-use/
├── .env                                  # SINGLE root .env (gitignored; local to each machine)
├── .env.example                          # Tracked root .env template for new machines
├── .gitignore                            # Ignores .env, node_modules, coverage, dist
├── CONSTITUTION.md                       # Project-wide engineering rulebook
├── package.json                          # Root scripts (start, seed, test, test:coverage)
├── scripts/
│   ├── coverage.js                       # Formats overall coverage table (no Uncovered Line #s)
│   └── coverage-all.js                   # Aggregates inventory-be + inventory-manager coverage
├── inventory-be/                         # Express + Sequelize ORM + PostgreSQL (:4001)
│   ├── src/
│   │   ├── config/database.js            # Sequelize pooled connection (reads root .env)
│   │   ├── models/Product.js             # Product model + indexed columns
│   │   ├── repositories/productRepository.js # Indexed/lean queries (name OR sku search) + casts DECIMAL price to Number()
│   │   ├── services/productService.js
│   │   ├── controllers/productController.js
│   │   ├── routes/productRoutes.js
│   │   ├── seeders/seedProducts.js       # Idempotent seeder (safe on startup & CLI)
│   │   └── server.js                     # Syncs schema + runs idempotent seed when SEED_ON_START=true
│   └── tests/
│       └── services/
│           ├── productRepository.test.js # Includes name + SKU search coverage
│           └── productService.test.js
├── inventory-manager/                    # Single-Agent Middle Tier (:4002)
│   ├── src/
│   │   ├── tools/inventoryTools.js       # Deterministic inventory tools (get_product_stock, list_all_inventory, get_low_stock_items, etc.)
│   │   ├── services/
│   │   │   ├── guardrails.js             # Input/history validation, tool-free conversational routing (allowedTools: []), boundaries & tool scoping
│   │   │   ├── ollamaService.js          # Supports modelOverride, per-pass temperature & OLLAMA_DISABLE_THINKING
│   │   │   ├── agentRunner.js            # 2-pass tool loop (0.0 tool pass / 0.25 reply pass) + optional shortCircuit(toolResults) hook
│   │   │   ├── inventoryClientService.js
│   │   │   └── inventoryAgent/
│   │   │       ├── inventoryAgentService.js
│   │   │       └── prompt.js
│   │   ├── controllers/managerController.js # Emits dynamic SSE "{Agent} - {Model}" status events
│   │   ├── routes/managerRoutes.js
│   │   └── app.js                        # GET /api/health returns live root .env agent/model config
│   └── tests/
│       └── services/
│           ├── guardrails.test.js        # Covers input/history cap, allowedTools: [] conversational turns, boundaries & tool scoping
│           ├── ollamaService.test.js
│           ├── agentRunner.test.js       # Includes tests for split temperatures, allowedTools: [] & shortCircuit(toolResults) hook
│           ├── inventoryClientService.test.js
│           └── inventoryAgentService.test.js
└── inventory-fe/                         # React + Vite Chat Portal (:5173) — No automated UI tests
    └── src/App.jsx                       # Dynamic status badge (zero hardcoded models/agents)
```

### Personal Laptop $\rightarrow$ GitHub $\rightarrow$ Work Laptop Transfer Steps
1. **Personal Laptop (Codex Execution & Push):** Codex implements Lab 1, verifies `npm run test:coverage` and `npm start`, and pushes the repo (including `.env.example`, excluding `.env`) to GitHub.
2. **Work Laptop (Clone & First Boot):**
   * Clone the repository and run `npm install` across workspaces.
   * Copy `.env.example` to `./.env` at the project root and ensure PostgreSQL (`inventory_db`) and Ollama (`INVENTORY_MODEL`, e.g., `llama3.2:3b`) are running.
   * Run `npm start` — `inventory-be` syncs the `products` table and runs the idempotent seed automatically (`SEED_ON_START=true`), so the catalog is ready immediately without manual SQL imports.

---

## 7. Unit Testing & Overall Coverage Scope (Backend Services Only)

* **Included Services:** All backend services in **`inventory-be`** (`productRepository`, `productService`) and **`inventory-manager`** (`guardrails`, `ollamaService`, `agentRunner`, `inventoryClientService`, `inventoryAgentService`) must have isolated Vitest unit tests using Factory dependency injection.
* **Excluded Scope:** **`inventory-fe` (frontend) is explicitly excluded** from unit testing and coverage reports. UI layout, dynamic SSE status badges, root `.env` live reload, and end-to-end flows are verified manually against `TEST_PROMPTS.md`.
* **Coverage Output Format:** Vitest (`vitest.config.js` + `scripts/coverage.js`) outputs **overall coverage metrics only** (`File | % Stmts | % Branch | % Funcs | % Lines`), omitting the `Uncovered Line #s` column. Target: $\ge 90\%$ overall service coverage.