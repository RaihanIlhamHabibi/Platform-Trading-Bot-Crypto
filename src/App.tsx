import { useEffect, useMemo, useRef, useState } from 'react'
import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  createChart,
  type UTCTimestamp,
} from 'lightweight-charts'
import './App.css'

type Timeframe = '1h' | '4h' | '1d'

type Candle = {
  time: UTCTimestamp
  open: number
  high: number
  low: number
  close: number
  volume: number
}

type MacdPoint = {
  time: UTCTimestamp
  macd: number | null
  signal: number | null
  histogram: number | null
}

const API_URL = 'https://testnet.binance.vision/api/v3/klines'
const REFRESH_INTERVAL = 60_000

function calculateEma(values: Array<number | null>, period: number) {
  const result: Array<number | null> = Array(values.length).fill(null)
  let start = 0

  while (start < values.length) {
    while (start < values.length && values[start] === null) start += 1
    if (start >= values.length) break

    let end = start
    while (end < values.length && values[end] !== null) end += 1
    if (end - start >= period) {
      const firstValue = values[start]
      if (firstValue === null) {
        start = end
        continue
      }

      let previous =
        values.slice(start, start + period).reduce<number>((sum, value) => sum + (value ?? 0), 0) /
        period
      result[start + period - 1] = previous
      const multiplier = 2 / (period + 1)

      for (let index = start + period; index < end; index += 1) {
        const value = values[index]
        if (value === null) break
        previous = (value - previous) * multiplier + previous
        result[index] = previous
      }
    }
    start = end
  }

  return result
}

function calculateMacd(candles: Candle[]): MacdPoint[] {
  const closes = candles.map((candle) => candle.close)
  const fast = calculateEma(closes, 12)
  const slow = calculateEma(closes, 26)
  const macdValues = fast.map((value, index) => {
    const slowValue = slow[index]
    return value !== null && slowValue !== null ? value - slowValue : null
  })
  const signalValues = calculateEma(macdValues, 9)

  return candles.map((candle, index) => {
    const macd = macdValues[index]
    const signal = signalValues[index]
    return {
      time: candle.time,
      macd,
      signal,
      histogram: macd !== null && signal !== null ? macd - signal : null,
    }
  })
}

async function fetchCandles(timeframe: Timeframe, signal: AbortSignal): Promise<Candle[]> {
  const params = new URLSearchParams({
    symbol: 'BTCUSDT',
    interval: timeframe,
    limit: '500',
  })
  const response = await fetch(`${API_URL}?${params}`, { signal })
  if (!response.ok) {
    throw new Error(`Binance Testnet merespons dengan status ${response.status}.`)
  }

  const rows: unknown = await response.json()
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error('Binance Testnet tidak mengembalikan data candle.')
  }

  return rows.map((row: unknown) => {
    if (!Array.isArray(row) || row.length < 6) {
      throw new Error('Format data candle dari Binance tidak valid.')
    }
    const [openTime, open, high, low, close, volume] = row
    const candle: Candle = {
      time: Math.floor(Number(openTime) / 1000) as UTCTimestamp,
      open: Number(open),
      high: Number(high),
      low: Number(low),
      close: Number(close),
      volume: Number(volume),
    }
    if (Object.values(candle).some((value) => !Number.isFinite(value))) {
      throw new Error('Binance mengembalikan nilai candle yang tidak valid.')
    }
    return candle
  })
}

function formatPrice(value: number) {
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value)
}

function App() {
  const [timeframe, setTimeframe] = useState<Timeframe>('1h')
  const [showMacd, setShowMacd] = useState(true)
  const [candles, setCandles] = useState<Candle[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null)
  const [refreshKey, setRefreshKey] = useState(0)
  const hasCandles = useRef(false)
  const candleChartRef = useRef<HTMLDivElement>(null)
  const macdChartRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let active = true
    let controller: AbortController | null = null

    const load = async () => {
      controller?.abort()
      controller = new AbortController()
      setRefreshing(true)
      if (!hasCandles.current) setLoading(true)

      try {
        const result = await fetchCandles(timeframe, controller.signal)
        if (!active) return
        hasCandles.current = true
        setCandles(result)
        setError(null)
        setLastUpdated(new Date())
      } catch (requestError) {
        if (!active || (requestError instanceof Error && requestError.name === 'AbortError')) return
        setError(
          requestError instanceof Error
            ? requestError.message
            : 'Gagal memuat data dari Binance Testnet.',
        )
      } finally {
        if (active) {
          setLoading(false)
          setRefreshing(false)
        }
      }
    }

    void load()
    const timer = window.setInterval(() => void load(), REFRESH_INTERVAL)
    return () => {
      active = false
      controller?.abort()
      window.clearInterval(timer)
    }
  }, [timeframe, refreshKey])

  const macd = useMemo(() => calculateMacd(candles), [candles])
  const latest = candles.at(-1)
  const previous = candles.at(-2)
  const latestMacd = macd.at(-1)?.macd
  const candleChange =
    latest && previous ? ((latest.close - previous.close) / previous.close) * 100 : null

  useEffect(() => {
    const candleContainer = candleChartRef.current
    if (!candleContainer || candles.length === 0) return

    const chart = createChart(candleContainer, {
      autoSize: true,
      height: 420,
      layout: {
        background: { type: ColorType.Solid, color: '#0c1118' },
        textColor: '#8492a2',
        attributionLogo: false,
        fontFamily: 'Inter, ui-sans-serif, system-ui, sans-serif',
        fontSize: 11,
      },
      grid: {
        vertLines: { color: '#17212c' },
        horzLines: { color: '#17212c' },
      },
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: { borderColor: '#26313d' },
      timeScale: { borderColor: '#26313d', timeVisible: true, secondsVisible: false },
    })
    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: '#20b889',
      downColor: '#ef5b68',
      borderVisible: false,
      wickUpColor: '#20b889',
      wickDownColor: '#ef5b68',
    })
    candleSeries.setData(
      candles.map(({ time, open, high, low, close }) => ({ time, open, high, low, close })),
    )
    chart.timeScale().fitContent()

    let macdChart: ReturnType<typeof createChart> | null = null
    if (showMacd && macdChartRef.current) {
      macdChart = createChart(macdChartRef.current, {
        autoSize: true,
        height: 180,
        layout: {
          background: { type: ColorType.Solid, color: '#0c1118' },
          textColor: '#8492a2',
          attributionLogo: false,
          fontFamily: 'Inter, ui-sans-serif, system-ui, sans-serif',
          fontSize: 11,
        },
        grid: {
          vertLines: { color: '#17212c' },
          horzLines: { color: '#17212c' },
        },
        crosshair: { mode: CrosshairMode.Normal },
        rightPriceScale: { borderColor: '#26313d' },
        timeScale: {
          borderColor: '#26313d',
          timeVisible: true,
          secondsVisible: false,
          visible: false,
        },
      })
      const macdBars = macdChart.addSeries(HistogramSeries, {
        priceLineVisible: false,
        lastValueVisible: false,
        base: 0,
      })
      const macdLine = macdChart.addSeries(LineSeries, {
        color: '#51a8ff',
        lineWidth: 2,
        priceLineVisible: false,
        lastValueVisible: false,
      })
      const signalLine = macdChart.addSeries(LineSeries, {
        color: '#f0a64b',
        lineWidth: 2,
        priceLineVisible: false,
        lastValueVisible: false,
      })
      macdBars.setData(macd.map((point) =>
        point.histogram === null
          ? { time: point.time }
          : {
              time: point.time,
              value: point.histogram,
              color: point.histogram >= 0 ? '#20b889' : '#ef5b68',
            },
      ))
      macdLine.setData(macd.map((point) =>
        point.macd === null ? { time: point.time } : { time: point.time, value: point.macd },
      ))
      signalLine.setData(macd.map((point) =>
        point.signal === null ? { time: point.time } : { time: point.time, value: point.signal },
      ))
      macdChart.timeScale().fitContent()

      let syncingRange = false
      const syncCandleRange = () => {
        if (syncingRange || !macdChart) return
        const range = chart.timeScale().getVisibleLogicalRange()
        if (!range) return
        syncingRange = true
        macdChart.timeScale().setVisibleLogicalRange(range)
        syncingRange = false
      }
      const syncMacdRange = () => {
        if (syncingRange || !macdChart) return
        const range = macdChart.timeScale().getVisibleLogicalRange()
        if (!range) return
        syncingRange = true
        chart.timeScale().setVisibleLogicalRange(range)
        syncingRange = false
      }
      chart.timeScale().subscribeVisibleLogicalRangeChange(syncCandleRange)
      macdChart.timeScale().subscribeVisibleLogicalRangeChange(syncMacdRange)
    }

    return () => {
      chart.remove()
      macdChart?.remove()
    }
  }, [candles, macd, showMacd])

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="#" aria-label="Satoshi terminal home">
          <span className="brand-mark">₿</span>
          <span>SATOSHI<span className="brand-muted"> / TERMINAL</span></span>
        </a>
        <div className="topbar-right">
          <span className="network-indicator"><span className="status-dot" /> TESTNET DATA</span>
          <span className="topbar-divider" />
          <span className="topbar-caption">MARKET OVERVIEW</span>
        </div>
      </header>

      <section className="dashboard">
        <div className="page-heading">
          <div>
            <p className="eyebrow">MARKET / SPOT</p>
            <h1>Market overview</h1>
            <p className="page-subtitle">Binance Spot Testnet market data, refreshed every 60 seconds.</p>
          </div>
          <div className="updated-label">
            <span className={`status-dot ${refreshing ? 'is-refreshing' : ''}`} />
            {refreshing ? 'Updating market data' : 'Auto-refreshes every 60s'}
          </div>
        </div>

        <section className="market-card">
          <div className="market-summary">
            <div className="pair-identity">
              <span className="coin-icon">₿</span>
              <div>
                <div className="pair-title">BTC <span>/ USDT</span></div>
                <div className="pair-description">Bitcoin <span className="pair-separator">·</span> BTCUSDT</div>
              </div>
              <span className="market-tag">SPOT</span>
            </div>
            <div className="price-block">
              <span className="metric-label">LATEST PRICE <span className="price-currency">USDT</span></span>
              <div className="latest-price">
                {latest ? formatPrice(latest.close) : loading ? '—' : 'Unavailable'}
              </div>
            </div>
            <div className="summary-metrics">
              <div className="summary-metric">
                <span className="metric-label">LAST CANDLE CHANGE</span>
                <span className={`metric-value ${candleChange === null ? '' : candleChange >= 0 ? 'positive' : 'negative'}`}>
                  {candleChange === null ? '—' : `${candleChange >= 0 ? '+' : ''}${candleChange.toFixed(2)}%`}
                </span>
              </div>
              <div className="summary-metric">
                <span className="metric-label">CANDLE VOLUME</span>
                <span className="metric-value">{latest ? `${latest.volume.toFixed(4)} BTC` : '—'}</span>
              </div>
            </div>
          </div>

          <div className="chart-toolbar">
            <div className="chart-title">
              <span className="chart-title-main">BTC / USDT</span>
              <span className="chart-title-caption">· Candlestick</span>
            </div>
            <div className="chart-controls">
              <div className="timeframe-control" aria-label="Chart timeframe">
                {(['1h', '4h', '1d'] as const).map((value) => (
                  <button
                    className={timeframe === value ? 'timeframe-button selected' : 'timeframe-button'}
                    key={value}
                    onClick={() => setTimeframe(value)}
                    type="button"
                    aria-pressed={timeframe === value}
                  >
                    {value.toUpperCase()}
                  </button>
                ))}
              </div>
              <span className="control-divider" />
              <label className="macd-toggle">
                <input
                  type="checkbox"
                  checked={showMacd}
                  onChange={(event) => setShowMacd(event.target.checked)}
                />
                <span className="toggle-track" aria-hidden="true"><span /></span>
                <span>Show MACD</span>
              </label>
              <button
                className="refresh-button"
                type="button"
                onClick={() => setRefreshKey((key) => key + 1)}
                disabled={refreshing}
                aria-label="Refresh market data"
                title="Refresh market data"
              >
                <svg viewBox="0 0 20 20" aria-hidden="true">
                  <path d="M16.4 8A6.5 6.5 0 0 0 4.7 5.2L3 7m0 0V3.7M3 7h3.3M3.6 12a6.5 6.5 0 0 0 11.7 2.8L17 13m0 0v3.3M17 13h-3.3" />
                </svg>
              </button>
            </div>
          </div>

          {error && (
            <div className="error-banner" role="alert">
              <span className="error-icon">!</span>
              <div>
                <strong>Unable to update market data</strong>
                <p>{error} Check your connection and try again.</p>
              </div>
              <button type="button" onClick={() => setRefreshKey((key) => key + 1)}>Retry</button>
            </div>
          )}

          {loading && candles.length === 0 ? (
            <div className="chart-placeholder" role="status">
              <span className="loader" />
              <span>Connecting to Binance Testnet…</span>
            </div>
          ) : candles.length === 0 ? (
            <div className="chart-placeholder empty-state">
              <span className="empty-chart-icon">⌁</span>
              <strong>Market data is not available</strong>
              <span>Try refreshing the data in a moment.</span>
            </div>
          ) : (
            <div className="chart-stack">
              <div className="main-chart-wrap">
                <div className="series-legend">
                  <span><i className="legend-dot green" /> Up</span>
                  <span><i className="legend-dot red" /> Down</span>
                  {latest && <span className="ohlc-summary">O {formatPrice(latest.open)} <b>H {formatPrice(latest.high)}</b> <b>L {formatPrice(latest.low)}</b> C {formatPrice(latest.close)}</span>}
                </div>
                <div className="chart-container main-chart" ref={candleChartRef} />
              </div>
              {showMacd && candles.length > 0 && (
                <div className="macd-panel">
                  <div className="macd-heading">
                    <span className="macd-name">MACD <span>(12, 26, 9)</span></span>
                    <span className="macd-legend">
                      <span className="macd-blue">MACD</span>
                      <span className="macd-orange">Signal</span>
                      <span><i className="legend-dot green" /> Histogram</span>
                    </span>
                      <span className="macd-values">{latestMacd == null ? '—' : latestMacd.toFixed(2)}</span>
                  </div>
                  <div className="chart-container macd-chart" ref={macdChartRef} />
                </div>
              )}
            </div>
          )}
          <footer className="chart-footer">
            <span><span className="status-dot" /> Data source: Binance Spot Testnet</span>
            <span>{lastUpdated ? `Last updated ${lastUpdated.toLocaleTimeString()}` : 'Waiting for first update'}</span>
          </footer>
        </section>

        <p className="disclaimer">
          Testnet prices are for development and may differ from live Binance markets. This dashboard is for informational purposes only.
        </p>
      </section>
    </main>
  )
}

export default App
