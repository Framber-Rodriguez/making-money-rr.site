# making-money-RR.site

Making Money: a live signal desk for gold, silver, oil, forex, stocks, index ETFs and crypto.

## Run
Serve this directory with any static HTTP server (for example `python -m http.server 8000`) and open http://localhost:8000.

## What it does
- **Live prices.** Crypto streams tick by tick from Kraken (no setup). Gold, forex, indices, stocks and oil come from your own broker through MT5: the `mt5/MakingMoneyBridge.mq5` Expert Advisor sends every Market Watch symbol to Supabase once per second (free), and the page reads it with a private connection code (Menu → Data connection). One-time server setup: run `migrations/20261202_mt5_bridge.sql` from the making-money-api repo in the Supabase SQL Editor.
- **Signal Desk.** BUY / SELL / WAIT call with entry, entry zone, stop and two targets; buy and sell probabilities with A–D quality grades; a projected 30-minute path with a 25–75% range on the chart; an OB-style structure scanner (trend, valid highs/lows, LH/LL, state, continuation rate, trend streak, retest odds, 🔥 rating). The signal is recalculated on every closed candle; the chart and price move with every tick.
- **Accounts.** Email sign-in, 15-minute trial, profile and subscription (Supabase backend in `making-money-api`).

TradingView chart embeds cannot share their prices with another website, so the desk uses its own live feeds.

Percentages are historical frequencies on the loaded history of each market, not guarantees.

## Tests
`node --test`
