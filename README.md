# making-money-RR.site

Making Money: a live signal desk for gold, silver, oil, forex, stocks, index ETFs and crypto.

## Run
Serve this directory with any static HTTP server (for example `python -m http.server 8000`) and open http://localhost:8000.

## What it does
- **Live crypto.** Bitcoin, Ethereum, Solana and other major coins stream tick by tick from Kraken (no setup).
- **TradingView indicator.** `tradingview/making-money-signal-desk.pine` brings the same Signal Desk to any TradingView chart (gold, forex, indices, stocks, crypto) using TradingView's own data. Paste it into the Pine Editor; instructions are in the app (Menu → TradingView indicator).
- **One strategy at a time.** The desk reads the market state and picks a single named strategy: Pullback (trend), Breakout (squeeze) or Range (sideways). Counter-trend is known but switched off. It replays that strategy on the chart's history and only calls BUY/SELL when its record passes a safety filter (12+ trades, 60%+ wins, positive average result); otherwise it says WAIT and what to wait for. No strategy can guarantee 80% certainty, so the real record is always shown.
- **Signal Desk.** BUY / SELL / WAIT call with entry, entry zone, stop and two targets; buy and sell probabilities with A–D quality grades; a projected 30-minute path with a 25–75% range on the chart; an OB-style structure scanner (trend, valid highs/lows, LH/LL, state, continuation rate, trend streak, retest odds, 🔥 rating). The signal is recalculated on every closed candle; the chart and price move with every tick.
- **Accounts.** Email sign-in, 15-minute trial, profile and subscription (Supabase backend in `making-money-api`).

TradingView chart data cannot be read by another website, so non-crypto markets are analysed inside TradingView by the indicator.

Percentages are historical frequencies on the loaded history of each market, not guarantees.

## Tests
`node --test`
