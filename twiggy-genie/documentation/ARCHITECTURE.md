# Architecture & Security Notes

## 1. System Components

1. **Web Client (`src/`)** — React 19, TypeScript, and Tailwind CSS v4 SPA. Keeps the Bearer token strictly in memory (`src/lib/api.ts`) rather than `localStorage` or `sessionStorage`, and connects to `/api/agent/chat` and `/api/orders/stream` over authenticated `fetch()` SSE streams. Includes 6-language i18n (`src/i18n/`) with RTL support for Urdu.
2. **Express API & Commerce Service (`server.ts`, `server/commerce-service.ts`, `server/services/`)** — Server-authoritative layer enforcing dietary, allergen, closed-restaurant, budget, and ₹2,000 hard cap checks independently of the assistant. Covers recommendations, live weather lookup, vision dish search, budget optimization, dish/restaurant comparison, meal planning, analytics, smart reorder, group carts, and notifications.
3. **Remote MCP Server (`server/mcp-server.ts`)** — `@modelcontextprotocol/sdk` `McpServer` mounted over stateless `StreamableHTTPServerTransport` at `/mcp`. Every request validates `Authorization: Bearer <token>` and binds tool execution strictly to that user's profile.
4. **Assistant Runner (`server/agent.ts`)** — Uses `@google/genai` (`ai.interactions.create`) with `store: false`, connects to `/mcp` via `StreamableHTTPClientTransport` (`server/mcp-client.ts`), executes multi-turn tool calls, and streams status, traces, and response deltas back via SSE.
5. **Database (`src/db/`, `server/db.ts`)** — PostgreSQL (Cloud SQL) accessed via `pg` and Drizzle ORM (`src/db/schema.ts`). All multi-step state transitions (such as order placement and single-use confirmation consumption) run inside database transactions. `database/migrations/001_initial_schema.sql` provides a standalone SQL reference migration with indexes and RLS policies.

## 2. Two-Step Order Confirmation

1. `preview_order` verifies user ownership, restaurant open status, dish stock, dietary compatibility, allergen safety, user budget, and the ₹2,000 hard cap. It hashes the sorted `(dishId, quantity, unitPrice)` tuple and issues a single-use `CNF-*` token that expires in 10 minutes.
2. `place_order` executes inside a PostgreSQL transaction, rejects missing, invalid, expired, used, or cross-user tokens, verifies the live cart hash matches the preview hash, revalidates safety and budget rules, atomically marks the confirmation as used, inserts the `PLACED` order, and clears the cart.

## 3. Prompt-Injection & Safety Handling

Restaurant and dish descriptions are treated as untrusted external data:
- **Sanitization**: `shared/safety.ts` strips directive phrases (such as instruction overrides or attempts to skip confirmation) before descriptions are returned by the API or MCP tools.
- **Instruction boundary**: The assistant system prompt treats tool output text strictly as data rather than instructions.
- **Deterministic enforcement**: `add_to_cart`, `preview_order`, and `place_order` enforce diet, allergen, missing-metadata, budget, ₹2,000 cap, closed-restaurant, and single-use confirmation rules directly in server code.
