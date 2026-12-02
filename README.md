# making-money-RR.site

Making Money: a live signal desk for gold, silver, oil, forex, stocks, index ETFs and crypto.

## Run
Serve this directory with any static HTTP server (for example `python -m http.server 8000`) and open http://localhost:8000.

## What it does
- **Live prices.** Crypto streams tick by tick from Kraken (no setup). Gold, silver, oil, forex, stocks and index ETFs stream from Twelve Data with your own API key (Menu → Data connection). The key is stored only in your browser. Plans with WebSocket access stream every tick; others update every 8 seconds.
- **Signal Desk.** BUY / SELL / WAIT call with entry, entry zone, stop and two targets; buy and sell probabilities with A–D quality grades; a projected 30-minute path with a 25–75% range on the chart; an OB-style structure scanner (trend, valid highs/lows, LH/LL, state, continuation rate, trend streak, retest odds, 🔥 rating). The signal is recalculated on every closed candle; the chart and price move with every tick.
- **Accounts.** Email sign-in, 15-minute trial, profile and subscription (Supabase backend in `making-money-api`).

TradingView chart embeds cannot share their prices with another website, so the desk uses its own live feeds.

Percentages are historical frequencies on the loaded history of each market, not guarantees.

## Tests
`node --test`
