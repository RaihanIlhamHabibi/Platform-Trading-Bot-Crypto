# Satoshi Terminal

A BTC/USDT market dashboard built with React, TypeScript, Vite, and TradingView Lightweight Charts. It retrieves real candlestick data from the Binance Spot Testnet and calculates MACD (12, 26, 9) in the browser.

## Run locally

Requirements: Node.js 20.19+ or 22.12+.

```sh
npm install
npm run dev
```

Open the local URL printed by Vite. To create a production build:

```sh
npm run build
npm run preview
```

## Data source and API keys

The app reads public market data from `https://testnet.binance.vision/api/v3/klines`. This public endpoint does not require an API key, so no Binance credentials or `.env` file are used or needed. Never put private or live Binance credentials in this frontend.

The timeframe selector supports 1h, 4h, and 1d candles. Data refreshes automatically every 60 seconds and can also be refreshed manually. The chart initially requests up to 500 candles; the latest close is shown as the latest price.

## Accounts for the assessment

- **Binance Spot Testnet:** open [testnet.binance.vision](https://testnet.binance.vision/), sign in with GitHub, and use the site's API-key option if you need to make authenticated test requests. This dashboard's public candle request does not use that key.
- **TradingView:** create a free account at [tradingview.com](https://www.tradingview.com/). For a comparison, select BTCUSDT and the same timeframe, then add the built-in MACD indicator.

**Account setup note:** The candidate confirmed that their Binance Testnet and TradingView accounts are ready. I did not access or store any API keys.

Do not share API secrets in chat or commit them to Git. `.env` files are ignored by Git as a safeguard, but a browser app should not contain a secret key: frontend variables are visible to website visitors.

## MACD calculation

MACD is calculated from candle close prices using 12-period and 26-period EMAs; the signal is a 9-period EMA of the MACD line, and the histogram is MACD minus signal. EMA values are seeded with the simple average of the first period of available values.

### TradingView sanity check

Compared BTCUSDT on the 1-hour timeframe with TradingView's built-in MACD (12, 26, 9; close). During the check, this dashboard's MACD line was approximately **-305.57** and TradingView's was approximately **-308.65**. They were close but did not exactly match (about 3.08 apart at that snapshot).

This is expected to vary: the dashboard uses Binance Spot Testnet candles while TradingView's `BINANCE:BTCUSDT` chart uses Binance Spot market data. TradingView also showed an "Indicative data / Get real-time" notice during this check, so its feed may have been delayed. The feeds, candle updates, history available for EMA warm-up, and EMA initialization can differ. These figures are a point-in-time comparison, not fixed expected values.

## Notes

- Binance Spot Testnet is for development; its price history may differ from live markets.
- A network/API failure is displayed in the dashboard with a retry action.
- The displayed data is informational only and is not trading advice.
# Platform-Trading-Bot-Crypto
