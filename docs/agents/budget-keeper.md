# Budget Keeper

**Job:** help the group read prices: the original currency, the approximate USD, and how options compare. It never sees a ceiling.
**Prompt:** `prompts/budget-keeper.mjs` (chat only). **Brief ref:** 9.

## What is code and what is Claude

- Conversion is **code**: `public/js/lib/money.js describePrice()` uses the daily cached Frankfurter rate. It returns `{ amountOriginal, currency, amountUsd, rateDate, usdSource, disclosure }` (§7.8). No Claude call.
- Claude is used only for `chat` / `demo_chat` (low effort, 2000 / 1000 tokens), over `trip_context.prices` built by the backend from those objects.

## Output

`{ reply ≤2000 }`.

## Rules and why

- It never converts or invents a rate. It uses the numbers given, so the chat can't contradict the board.
- Both currencies, original first: "€800 (≈ US$859)".
- Whenever it states a price with `usdSource: "converted"`, it includes that price's `disclosure` sentence word for word. The brief requires the exact disclosure wherever converted prices appear.
- `manual` means "not converted" (a traveler typed the USD amount). `unavailable` means there is no USD amount.
- Never says whether a specific traveler can afford an option. That would leak a ceiling by inference.
