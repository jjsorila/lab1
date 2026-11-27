# Project Constitution — AI-Powered Inventory Management Portal

This document is the permanent, non-negotiable engineering rulebook governing **all current and future labs** of this project. Every implementation plan, new agent, microservice, and refactor must strictly comply with these articles.

## Article I — Technology Stack & Workspace Architecture

1. **Runtime & Module System:** Node.js (ESM, `"type": "module"`) across all JavaScript workspaces.
2. **Database & ORM (`inventory-be`):** PostgreSQL (`inventory_db`) accessed **exclusively** through **Sequelize ORM v6** (`sequelize`, `pg`, `pg-hstore`). Raw SQL strings are prohibited in controllers or services. Numeric `DECIMAL` fields returned as strings by PostgreSQL must be cast to `Number()` in the repository/service layer before arithmetic or JSON serialization.
3. **AI Middle Tier (`inventory-manager`):** Express server orchestrating agents and communicating with a local **Ollama** instance via HTTP.
4. **Frontend (`inventory-fe`):** React + Vite + Tailwind CSS chat portal communicating with `inventory-manager` over `GET /api/health` and `POST /api/chat` (Server-Sent Events).
5. **External & Mock Services (`suppliers/` and future integrations):** Local `json-server` mock APIs (e.g., `apex-supply.json` on `:4003`, `vanguard-wholesale.json` on `:4004`) and any future external microservices must be isolated behind dedicated client services in `inventory-manager`.
6. **Testing Framework:** **Vitest** for all backend service unit tests and coverage reporting.

## Article II — Single Root `.env` Policy, Git Portability & Live Reload

1. **One `.env` File at Project Root:** All environment variables for `inventory-be`, `inventory-manager`, external service URLs, and Ollama models across all labs **must live in a single `.env` file at the project root** (`./.env`). Do **not** create separate `.env` files inside sub-workspaces.
2. **Git Portability & Multi-Machine Setup (Personal Laptop $\rightarrow$ GitHub $\rightarrow$ Work Laptop):**
   * `.env` must be listed in `.gitignore` and never committed with machine-specific secrets or paths; track a `.env.example` template at the project root so cloning onto any new machine (such as a work laptop) makes creating `./.env` straightforward.
   * Database schema sync and idempotent seeding must be safe across fresh clones and repeated restarts so moving across machines via Git never leaves an empty or broken initial catalog.
3. **Native Node Loading & Verified `.env` Live Watch:**
   * Backend services load the root `.env` directly via Node's `--env-file=../.env` flag and explicitly watch both the workspace and root `.env` so `.env` edits reliably trigger reloads:
     ```bash
     node --watch --watch-path=. --watch-path=../.env --env-file=../.env src/server.js
     ```
   * Editing any `<AGENT>_MODEL` variable in the root `.env` automatically restarts `inventory-manager` and reflects immediately in `GET /api/health` and the `inventory-fe` status badge without rebuilding the frontend.
4. **Canonical Root `.env` Schema (Extensible for Future Labs):**
   ```env
   # PostgreSQL & Inventory-BE
   INVENTORY_BE_PORT=4001
   DB_HOST=localhost
   DB_PORT=5432
   DB_NAME=inventory_db
   DB_USER=postgres
   DB_PASSWORD=postgres
   DATABASE_URL=postgres://postgres:postgres@localhost:5432/inventory_db
   DB_POOL_MAX=10
   DB_POOL_MIN=2
   DB_POOL_ACQUIRE=30000
   DB_POOL_IDLE=10000
   SEED_ON_START=true

   # Inventory-Manager (AI Middle Tier)
   INVENTORY_MANAGER_PORT=4002
   INVENTORY_BE_URL=http://localhost:4001

   # External Supplier & Mock APIs (json-server)
   SUPPLIER_APEX_PORT=4003
   SUPPLIER_APEX_URL=http://localhost:4003
   SUPPLIER_VANGUARD_PORT=4004
   SUPPLIER_VANGUARD_URL=http://localhost:4004

   # Ollama & Dynamic Per-Agent Models (Any tool-capable Ollama model)
   OLLAMA_BASE_URL=http://localhost:11434
   OLLAMA_DISABLE_THINKING=true
   ROUTER_MODEL=qwen2.5:3b
   INVENTORY_MODEL=llama3.2:3b
   SUPPLIER_MODEL=llama3.2:3b
   FAQ_MODEL=llama3.2:3b

   # Local Knowledge Base
   FAQ_DOCS_DIR=./docs/faq

   # Future Labs: Add new <AGENT>_MODEL variables, ports, and service URLs here
   ```

## Article III — Mandatory Design Patterns (Open/Closed Extensibility)

Code written in any lab must never require structural rewrites in subsequent labs. Every current and future service must follow these patterns:

1. **Repository Pattern (`inventory-be`):** Isolate all Sequelize queries (`findAll`, `findOne`, `Op.iLike`, `Op.gt`, `Op.eq`, `Op.lte`, etc.), index definitions, query bounding, and `DECIMAL` $\rightarrow$ `Number()` normalization inside repository modules (`src/repositories/`).
2. **Template Method (`agentRunner.js`):** Centralize the multi-pass Ollama tool-calling loop, tool allow-list checks, iteration caps, and an optional **`shortCircuit(toolResults)`** hook in one reusable runner shared unchanged by all specialist agents. If `shortCircuit(toolResults)` returns a non-null reply string, `agentRunner.js` terminates immediately before Pass 2.
3. **Strategy Pattern (All Specialist Agents):** Every current and future specialist agent (`inventoryAgent`, `supplierAgent`, `faqAgent`, and any future agents) must expose the uniform interface:
   ```js
   { id, name, model, handleQuery(query, history, { onStatus }) }
   ```
4. **Registry Pattern (`routerAgentService.js`):** Map delegation tool names to specialist strategies in `agentRegistry` so adding a new specialist agent in any future lab requires only registering one entry and its delegation tool—with zero changes to the core orchestration loop.
5. **Factory Pattern with Dependency Injection:** Every service exports a `create*Service(deps)` factory so Vitest unit tests can inject mocks cleanly without real network, filesystem, or database calls.
6. **Prompt Builder Pattern (`prompt.js`):** Keep system prompts outside service logic in dedicated `prompt.js` modules with clearly separated `ROLE`, `TOOL_RULES`, `GROUNDING_RULES`, and `OUTPUT_FORMAT` sections.

## Article IV — Model Swapping, Deterministic Math, DB Lookup Speed & Local Retrieval

1. **Model-Agnostic Per-Agent Configuration:** Every agent reads its model dynamically from root `.env` (`<AGENT>_MODEL`), allowing any **tool-capable** Ollama model (e.g., `llama3.2:3b`, `llama3.1:8b`, `qwen2.5:3b`, `qwen3:1.7b`, `phi4-mini`, `mistral`) to be swapped independently per agent with zero code changes.
   * **Thinking-Model Compatibility:** `ollamaService.js` passes `think: false` when `OLLAMA_DISABLE_THINKING=true` so reasoning models (like `qwen3`) remain fast during tool routing.
   * **Zero Model-Swap Latency Default:** Keeping specialist workers on the same default model (`llama3.2:3b`, `temperature: 0.1`) avoids disk/RAM model-reload delays during hybrid multi-agent queries.
2. **Database Lookup Optimization (`inventory-be`):**
   * **Indexes:** Define a `UNIQUE` index on `sku` and B-tree / composite indexes on `stock_status`, `stock`, `category`, and `price` in Sequelize models so lookups, status filters, and price/stock comparisons avoid sequential scans.
   * **Lean Queries & Connection Pooling:** Select explicit `attributes` (`raw: true` where plain DTOs are sufficient), enforce sensible query limits (`limit`), use parameterized `Op.iLike` / indexed equality checks rather than unindexed expressions, and configure Sequelize connection pooling (`DB_POOL_MAX`, `DB_POOL_MIN`, `DB_POOL_ACQUIRE`, `DB_POOL_IDLE`) from root `.env`.
3. **Zero LLM Mental Math:** Small local models ($3\text{B}$) must never compute totals, stock gaps, rankings, aggregations, or filters from raw JSON. All numeric calculations, comparisons, and status filters must be **pre-computed deterministically** in Sequelize or JavaScript before returning tool results.
4. **Non-Vectorized Local Document Retrieval:**
   * Local knowledge-base agents (such as `faqAgent`) read Markdown files from their configured docs directory, split them by `##` section headings into an in-memory index at startup, and retrieve top sections via normalized keyword/TF-IDF overlap in $< 1\text{ ms}$.
   * **Tokenizer Normalization:** Keyword tokenizers must normalize hyphenated variants (e.g., `"pre-order"` $\leftrightarrow$ `"preorder"`) and apply basic plural/suffix normalization (e.g., `"refunds"` $\rightarrow$ `"refund"`, `"returns"` $\rightarrow$ `"return"`) so minor phrasing differences never trigger false-negative short-circuits.
   * **Strictly Prohibited (Unless Explicitly Mandated by a Future Lab):** Do **not** introduce vector databases (Chroma, Qdrant, pgvector, etc.), external object storage, or embedding models (`nomic-embed-text`, etc.) for local Markdown FAQ retrieval.

## Article V — Code-Level Guardrails & Anti-Hallucination Laws

1. **Input & History Guardrail (`guardrails.js`):** Trim whitespace, strip control characters, reject empty prompts, cap user input at `1000` characters, and cap conversation `history` to the most recent `8` messages (`MAX_HISTORY_MESSAGES = 8`) before any LLM call to prevent context bloat and latency spikes.
2. **Execution Guardrail (`agentRunner.js`):** Enforce `MAX_TOOL_ROUNDS = 2` and validate every tool name requested by Ollama against the agent's registered allow-list.
3. **Deterministic Fallbacks:**
   * **Database Lookups:** When a record is missing in PostgreSQL, return a structured `{ found: false }` payload.
   * **External APIs:** Use `Promise.allSettled` across external/supplier HTTP calls so an unreachable service degrades gracefully with partial results instead of crashing the request.
   * **Document Retrieval:** When a document search returns `0` matching sections, **short-circuit deterministically** via `agentRunner.js`'s `shortCircuit(toolResults)` hook before Pass 2 with a grounded "not found" message.
   * **Unknown Routes:** If the Router hallucinates an unregistered delegation tool, return a safe fallback response instead of throwing an unhandled error.
4. **Package-Root Path Safety:** Any file-reading service must resolve relative paths against its own package root (using `import.meta.dirname` or `fileURLToPath(import.meta.url)`, never relying solely on `process.cwd()`), and restrict reads strictly to allowed extensions (e.g., `.md`) inside that resolved base directory to prevent path traversal and cwd fragility.

## Article VI — Dynamic UI Status Badge Contract (`inventory-fe`)

1. **Zero Hardcoded Names in Frontend:** `inventory-fe` must **never** hardcode agent names or model names in UI components.
2. **SSE `status` Events (Single & Parallel Hybrid):**
   * `inventory-manager` emits structured SSE `status` events with `label: "{Agent Name} - {Model}"` for single-agent execution and `label: "Ready"` when idle.
   * When delegating to 2+ workers in parallel (`Promise.all`), the Router emits a single combined label (e.g., `"Inventory Agent + FAQ Agent - llama3.2:3b"` when sharing a model, or `"Inventory Agent (llama3.2:3b) + Supplier Agent (qwen2.5:3b)"` when models differ) rather than allowing concurrent workers to overwrite each other's badge.
3. **Live Config Endpoint:** `GET /api/health` dynamically builds the active `agents` list from `process.env`, the Router, and `agentRegistry`. Any agent added in a future lab automatically surfaces in `/api/health` and the frontend status badge with **zero frontend code changes**.

## Article VII — Unit Testing & Coverage Governance

1. **Backend-Only Automated Testing Scope:** Vitest unit tests and coverage reports apply **exclusively to backend services** (`inventory-be`, `inventory-manager`, and any backend microservices added in future labs).
2. **Frontend Excluded:** **`inventory-fe` is explicitly excluded** from automated unit testing and coverage metrics; verify UI layout and end-to-end flows manually using `TEST_PROMPTS.md`.
3. **Coverage Output Format:** Coverage tables must display **overall summary columns only** (`File | % Stmts | % Branch | % Funcs | % Lines`) and **explicitly omit the `Uncovered Line #s` column**.
4. **Coverage Target:** Maintain $\ge 90\%$ overall unit test coverage across all backend services.