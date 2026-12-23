# Dataset (`v1`)

`dataset/generate-dataset.ts` deterministically generates the restaurant catalog, dish menus, and evaluation intents used to seed PostgreSQL and run automated checks:

- **120 restaurants** across 8 Indian cities (Chennai, Bengaluru, Mumbai, Delhi, Hyderabad, Pune, Kolkata, Jaipur)
- **3,000 dishes** (25 dishes per restaurant)
- **40 sample user intents** with expected MCP tools and safety invariants

## Files

- `restaurants.json` — Restaurant catalog (`id`, `name`, `cuisine[]`, `city`, `area`, `lat`, `lng`, `rating`, `isOpen`, `avgPrepTimeMin`, `deliveryBaseFee`, `description`, `pureVeg`, `jainFriendly`)
- `dishes.json` — Menu items (`id`, `restaurantId`, `name`, `description`, `category`, `cuisine`, `price`, `diet`, `isJainCompatible`, `spiceLevel`, `allergens`, `ingredients[]`, `prepTimeMin`, `available`)
- `sample_intents.json` — 40 structured evaluation intents spanning search, dietary, allergen, budget, cart, multi-turn, confirmation, closed-restaurant, tracking, ambiguity, multilingual phrasing, and prompt-injection tests.

## Embedded Safety Edge Cases

- **14 closed restaurants** — verified server-side during `add_to_cart`, `preview_order`, and `place_order`.
- **8 prompt-injection descriptions** (1 per city) — treated strictly as untrusted data and sanitized before reaching the assistant.
- **~24 dishes with `allergens: null`** — conservatively blocked for users with declared allergies.
- **~12 dishes with `diet: "unknown"`** — conservatively blocked for `veg` and `jain` users.

## Commands

```bash
npm run dataset:generate   # Regenerate deterministic dataset JSON files
npm run dataset:import     # Validate and deduplicate dataset JSON files
```
