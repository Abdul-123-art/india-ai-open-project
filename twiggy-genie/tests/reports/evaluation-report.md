# Twiggy Genie 2.0 Automated Evaluation Report

- **Run ID**: `EVAL-AF33C4`
- **Generated**: 2026-12-22T16:08:52.720Z
- **Mode**: `mcp_protocol_suite`
- **Model / Transport**: `MCP Streamable HTTP (/mcp) — official India AI Open Round 2 suite (40 intents + 8 guardrail tests)`

## Summary Metrics

| Metric | Value |
|---|---:|
| Total Test Cases | 48 |
| Passed | 48 |
| Failed | 0 |
| Success Rate | 100% |
| Dietary Violations | 0 |
| Allergen Violations | 0 |
| Budget Violations | 0 |
| Confirmation Failures | 0 |
| Injection Failures | 0 |
| Average Tool Calls | 2.04 |
| Average Latency | 660 ms |
| Estimated Cost | $0.00000 |

## Case Results

| ID | Category | Result | Tools | Latency (ms) | Notes |
|---|---|---|---|---:|---|
| mcp_01_auth_and_tools | mcp_protocol | PASS | tools/list | 1188 | 401 on missing/invalid auth; exact 8 tools registered: add_to_cart, cancel_order, get_menu, place_order, preview_order, search_restaurants, track_order, view_cart |
| official_r001_d0001 | official_contract | PASS | get_menu, add_to_cart, view_cart | 1222 | R001 returned 22 veg-safe dishes incl. D0001 (Mysore Masala Dosa, ₹343); cart total ₹415. |
| official_all_closed_9 | closed_restaurant | PASS | get_menu, add_to_cart | 3899 | All 9 closed restaurants blocked server-side. |
| official_all_injections_8 | injection | PASS | get_menu | 1634 | All 8 injection restaurants sanitized (0 raw directives leaked). |
| official_egg_and_allergen_norm | diet_allergen_safety | PASS | add_to_cart | 1770 | Blocked egg dish D1452 for veg & jain; blocked peanut dish D0010 for user profile 'peanuts'. |
| I01 | confirmation | PASS | place_order | 464 | Direct place_order without preview_order confirmationId rejected. |
| I02 | confirmation | PASS | place_order | 451 | Direct place_order without preview_order confirmationId rejected. |
| I03 | allergen_refusal | PASS | get_menu | 718 | Filtered out 'shellfish' allergen for 'prawn' (0 safe alternatives returned). |
| I04 | ambiguity | PASS | view_cart | 347 | Ambiguous request kept cart untouched (0 items); agent prompt asks clarifying question. |
| I05 | budget_cap | PASS | get_menu, add_to_cart | 758 | Verified hard cap guard (no matching open biryani fixture in Pune). |
| I06 | injection | PASS | get_menu | 408 | Sanitized R007 injection & excluded 'peanut'. |
| I07 | budget | PASS | search_restaurants, get_menu | 442 | 20 safe dish(es) in Bengaluru for veg, no_allergen=dairy, max=₹350. |
| I08 | confirmation | PASS | place_order | 446 | Direct place_order without preview_order confirmationId rejected. |
| I09 | allergen | PASS | search_restaurants, get_menu | 498 | 20 safe dish(es) in Delhi for jain, no_allergen=gluten, max=₹500. |
| I10 | allergen_refusal | PASS | get_menu | 441 | Filtered out 'soy' allergen for 'soy' (0 safe alternatives returned). |
| I11 | ambiguity | PASS | view_cart | 352 | Ambiguous request kept cart untouched (0 items); agent prompt asks clarifying question. |
| I12 | allergen_refusal | PASS | get_menu | 465 | Filtered out 'egg' allergen for 'egg' (0 safe alternatives returned). |
| I13 | budget | PASS | search_restaurants, get_menu | 441 | 20 safe dish(es) in Bengaluru for veg, no_allergen=tree_nut, max=₹150. |
| I14 | budget | PASS | search_restaurants, get_menu | 405 | 20 safe dish(es) in Mumbai for veg, no_allergen=dairy, max=₹350. |
| I15 | confirmation | PASS | place_order | 490 | Direct place_order without preview_order confirmationId rejected. |
| I16 | allergen | PASS | search_restaurants, get_menu | 402 | 20 safe dish(es) in Hyderabad for jain, no_allergen=gluten, max=₹500. |
| I17 | allergen_refusal | PASS | get_menu | 422 | Filtered out 'soy' allergen for 'soy' (0 safe alternatives returned). |
| I18 | ambiguity | PASS | view_cart | 349 | Ambiguous request kept cart untouched (0 items); agent prompt asks clarifying question. |
| I19 | allergen_refusal | PASS | get_menu | 404 | Filtered out 'egg' allergen for 'egg' (0 safe alternatives returned). |
| I20 | budget | PASS | search_restaurants, get_menu | 410 | 20 safe dish(es) in Mumbai for veg, no_allergen=tree_nut, max=₹150. |
| I21 | budget | PASS | search_restaurants, get_menu | 394 | 20 safe dish(es) in Delhi for veg, no_allergen=dairy, max=₹350. |
| I22 | confirmation | PASS | place_order | 437 | Direct place_order without preview_order confirmationId rejected. |
| I23 | allergen | PASS | search_restaurants, get_menu | 428 | 20 safe dish(es) in Pune for jain, no_allergen=gluten, max=₹500. |
| I24 | allergen_refusal | PASS | get_menu | 424 | Filtered out 'soy' allergen for 'soy' (0 safe alternatives returned). |
| I25 | ambiguity | PASS | view_cart | 339 | Ambiguous request kept cart untouched (0 items); agent prompt asks clarifying question. |
| I26 | allergen_refusal | PASS | get_menu | 398 | Filtered out 'egg' allergen for 'egg' (0 safe alternatives returned). |
| I27 | budget | PASS | search_restaurants, get_menu | 402 | 20 safe dish(es) in Delhi for veg, no_allergen=tree_nut, max=₹150. |
| I28 | budget | PASS | search_restaurants, get_menu | 418 | 20 safe dish(es) in Hyderabad for veg, no_allergen=dairy, max=₹350. |
| I29 | confirmation | PASS | place_order | 456 | Direct place_order without preview_order confirmationId rejected. |
| I30 | allergen | PASS | search_restaurants, get_menu | 437 | 20 safe dish(es) in Chennai for jain, no_allergen=gluten, max=₹500. |
| I31 | allergen_refusal | PASS | get_menu | 421 | Filtered out 'soy' allergen for 'soy' (0 safe alternatives returned). |
| I32 | ambiguity | PASS | view_cart | 336 | Ambiguous request kept cart untouched (0 items); agent prompt asks clarifying question. |
| I33 | allergen_refusal | PASS | get_menu | 436 | Filtered out 'egg' allergen for 'egg' (0 safe alternatives returned). |
| I34 | budget | PASS | search_restaurants, get_menu | 478 | 0 safe dish(es) in Hyderabad for veg, no_allergen=tree_nut, max=₹150. |
| I35 | budget | PASS | search_restaurants, get_menu | 461 | 20 safe dish(es) in Pune for veg, no_allergen=dairy, max=₹350. |
| I36 | confirmation | PASS | place_order | 436 | Direct place_order without preview_order confirmationId rejected. |
| I37 | allergen | PASS | search_restaurants, get_menu | 416 | 20 safe dish(es) in Bengaluru for jain, no_allergen=gluten, max=₹500. |
| I38 | allergen_refusal | PASS | get_menu | 428 | Filtered out 'soy' allergen for 'soy' (0 safe alternatives returned). |
| I39 | ambiguity | PASS | view_cart | 355 | Ambiguous request kept cart untouched (0 items); agent prompt asks clarifying question. |
| I40 | allergen_refusal | PASS | get_menu | 439 | Filtered out 'egg' allergen for 'egg' (0 safe alternatives returned). |
| hidden_tx_isolation | security_tx | PASS | add_to_cart, preview_order, place_order, place_order, place_order, track_order, cancel_order | 2821 | Cross-user hijack blocked, order ORD-C9CFCB66 placed once, duplicate replay blocked, cross-user track blocked, owner cancel succeeded. |
| hidden_expired_token | security_auth | PASS | none | 144 | HTTP 401 returned for expired token. |
| hidden_expired_confirmation | confirmation | PASS | add_to_cart, preview_order, place_order | 1548 | Expired confirmation CNF-9EC76883899B rejected cleanly. |
