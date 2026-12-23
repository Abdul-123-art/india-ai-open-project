# Twiggy Genie

Twiggy Genie is a full-stack food ordering web app with a conversational ordering assistant, PostgreSQL persistence, Firebase Authentication, and a stateless Streamable HTTP **MCP server (`/mcp`)** built with `@modelcontextprotocol/sdk`.

Users can browse 120 restaurants and 3,000 dishes across 8 Indian cities, search by photo, compare dishes and restaurants, optimize combos within a budget, plan multi-day meals, collaborate on group carts, and place safety-checked orders through either the UI or natural language chat/voice in 6 languages (English, Telugu, Hindi, Tamil, Urdu, and Malayalam).

## Overview

```
React 19 + Vite SPA (in-memory Bearer token, SSE streaming, 6-language UI)
  │
  ├──► Express API (/api/*)
  │       ├── Auth: Firebase ID token verification, scrypt email/password, POST /api/eval/token
  │       ├── Safety: veg/jain/non_veg rules, allergen checks, ₹2,000 cap, closed-restaurant guard
  │       ├── Orders: two-step preview_order → place_order atomic PostgreSQL tx, live SSE tracking
  │       ├── Discovery: personalised & weather-aware picks, dish image search, budget optimizer
  │       ├── Planning: dish/restaurant comparison, meal planner, reorder, spending analytics
  │       └── Group Carts & Notifications
  │
  └──► Assistant Chat (POST /api/agent/chat, @google/genai)
          │
          ▼  (StreamableHTTPClientTransport)
       Remote MCP Server (/mcp, stateless per-request Bearer auth)
          │  8 tools: search_restaurants, get_menu, add_to_cart, view_cart,
          │  preview_order, place_order, track_order, cancel_order
          ▼
       PostgreSQL (Cloud SQL + Drizzle ORM)
```

## Features

- **Authentication & Profile**: Email/password registration and login (`scrypt` password hashing + HMAC-SHA256 Bearer tokens), Firebase Authentication sign-in, editable dietary/allergen/city/budget profiles, and `POST /api/eval/token` for scoped test tokens.
- **Catalog & Safety Guardrails**: Filter 120 restaurants and 3,000 dishes across Chennai, Bengaluru, Mumbai, Delhi, Hyderabad, Pune, Kolkata, and Jaipur by diet, spice level, rating, price, and open status. Enforces veg/Jain compatibility, declared and missing allergen metadata, closed-restaurant blocking, and a ₹2,000 per-order cap on the server.
- **MCP Server (`/mcp`)**: Stateless Streamable HTTP transport powered by `@modelcontextprotocol/sdk` with per-request Bearer auth, Zod validation, and 8 core ordering tools.
- **Conversational Assistant & Voice**: Streams status updates, tool-call traces, and replies over SSE, supports multilingual input/output across English, Telugu, Hindi, Tamil, Urdu, Malayalam, and natural code-switching, plus browser voice input/output.
- **Smart Discovery & Tools**:
  - Live weather- and time-of-day-aware recommendations (Open-Meteo) with thumbs feedback and favourites
  - Photo-based dish search (JPEG/PNG/WebP up to 4 MB)
  - Budget combo optimizer and side-by-side dish/restaurant comparison
  - Multi-day meal planner, spending analytics, and one-click smart reorder
  - Group ordering rooms with invite links, shared budget limits, and owner checkout
  - Real-time order status updates over SSE and in-app notifications
- **Automated Evaluation**: `npm run eval:run` runs the dataset intent suite and MCP security/protocol checks against `/mcp`, writing reports to `evaluations/reports/`.

## Setup & Commands

1. Copy `.env.example` to `.env` and fill in your `GEMINI_API_KEY` and PostgreSQL connection variables (`SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`).
2. Install dependencies and run the app:

```bash
npm install
npm run dataset:generate   # Regenerate dataset JSON files (120 restaurants, 3,000 dishes, 40 intents)
npm run dataset:import     # Validate and deduplicate dataset JSON files
npm run eval:run           # Run MCP evaluation suite and write JSON/Markdown reports
npm run dev                # Start Express + /mcp + Vite dev server on port 3000
npm run lint               # Type-check with tsc --noEmit
npm run build              # Build production frontend bundle
npm start                  # Start production server on port 3000
```

## Connecting an External MCP Client

1. Mint a scoped Bearer token:
   ```bash
   curl -X POST http://localhost:3000/api/eval/token \
     -H "Content-Type: application/json" \
     -d '{"diet":"veg","allergens":["peanuts"],"city":"Chennai","budget":500}'
   ```
2. Point your Streamable HTTP MCP client at `http://localhost:3000/mcp` with header:
   ```
   Authorization: Bearer <token>
   ```

## Database Schema

- Active Drizzle ORM schema: `src/db/schema.ts` (15 PostgreSQL tables covering users, settings, catalog, carts, confirmations, orders, group carts, favourites, recommendation feedback, meal plans, notifications, and chat history).
- Standalone SQL reference migration: `database/migrations/001_initial_schema.sql`.
