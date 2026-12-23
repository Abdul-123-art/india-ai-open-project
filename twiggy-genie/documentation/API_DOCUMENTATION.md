# API & MCP Reference

All `/api/*` endpoints except `/api/health`, `/api/mcp/info`, `/api/eval/token`, `/api/auth/register`, and `/api/auth/login` require `Authorization: Bearer <token>`.

## Health & Auth

- `GET /api/health` — Server and database readiness check
- `GET /api/mcp/info` — Remote MCP endpoint summary and tool metadata
- `POST /api/eval/token` — Mint a scoped Bearer token from `{ diet, allergens, city, budget }`
- `POST /api/auth/register` — Register an email/password account (`scrypt` salted hash)
- `POST /api/auth/login` — Authenticate and receive a Bearer token
- `GET /api/profile` / `PUT /api/profile` — Fetch or update the authenticated user profile
- `GET /api/settings` / `PUT /api/settings` — Language, theme, font size, voice, and personalization preferences
- `GET /api/memory` / `POST /api/memory` / `DELETE /api/memory/:index` / `DELETE /api/memory` — Manage preference memory notes
- `DELETE /api/chat/history` — Clear saved assistant chat history

## Catalog, Discovery & Search

- `GET /api/restaurants?q=&city=&cuisine=&minRating=&openOnly=&pureVeg=&jainFriendly=&limit=`
- `GET /api/restaurants/:id/menu?q=&diet=&spiceLevel=&maxPrice=&includeBlocked=&availableOnly=`
- `GET /api/dishes?q=&diet=&spiceLevel=&maxPrice=`
- `POST /api/vision/search` — Search matching dishes from a base64 JPEG/PNG/WebP image (max 4 MB)
- `GET /api/context/recommendations` — Time-of-day meal suggestions
- `GET /api/recommendations` — Personalized & weather-aware recommendations
- `POST /api/recommendations/feedback` — Save thumbs up/down feedback
- `GET /api/weather` — Current local weather lookup (Open-Meteo)
- `GET /api/favourites` / `POST /api/favourites/toggle` — Saved restaurants and dishes
- `POST /api/budget/optimize` — Suggest safe dish combos within a target budget
- `POST /api/compare/restaurants` / `POST /api/compare/dishes` — Side-by-side comparisons

## Cart, Orders, Planning & Groups

- `GET /api/cart`
- `POST /api/cart/items` — `{ dishId, quantity, replaceExistingCart? }`
- `PATCH /api/cart/items/:dishId` — `{ quantity }` (`0` removes)
- `DELETE /api/cart`
- `POST /api/orders/preview` — Validate cart and issue an expiring `confirmationId`
- `POST /api/orders/place` — Atomically place order using a valid `confirmationId`
- `GET /api/orders` / `GET /api/orders/:id`
- `GET /api/orders/stream` — Authenticated SSE stream for live status updates
- `POST /api/orders/:id/cancel` — Allowed while `PLACED` or `ACCEPTED`
- `POST /api/orders/:id/advance` — Advance simulated status (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`)
- `POST /api/orders/:id/reorder` — Re-validate past order items against current rules and create a fresh preview
- `GET /api/meal-plans` / `POST /api/meal-plans/generate` / `DELETE /api/meal-plans/:planId/items/:itemId` / `DELETE /api/meal-plans/:planId`
- `GET /api/analytics` — Spending, savings, and order history metrics
- `GET /api/notifications` / `POST /api/notifications/read`
- `GET /api/group-carts` / `POST /api/group-carts` / `GET /api/group-carts/:code` / `POST /api/group-carts/:code/items` / `POST /api/group-carts/:code/checkout`

## Remote MCP Endpoint (`POST /mcp`)

8 tools registered via `@modelcontextprotocol/sdk`:
1. `search_restaurants`
2. `get_menu`
3. `add_to_cart`
4. `view_cart`
5. `preview_order`
6. `place_order`
7. `track_order`
8. `cancel_order`

## Assistant & Evaluation

- `POST /api/agent/chat` — Authenticated SSE stream emitting `status`, `tool_start`, `tool_end`, `text_delta`, `cart_update`, `done`, and `error`
- `GET /api/eval/intents` — List dataset sample intents
- `GET /api/eval/report` — Fetch the latest evaluation report
- `POST /api/eval/run` — Execute the MCP evaluation suite
