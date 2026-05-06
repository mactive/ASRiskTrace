import type { DashboardResponse, Status } from "./types";

const today = "2026-05-01";

function pointSeries(start: number, values: number[]) {
  return values.map((value, index) => ({
    date: `2026-04-${String(start + index).padStart(2, "0")}`,
    value,
  }));
}

function sectorStatus(value: number): Status {
  if (value < 25) return "risk";
  if (value < 40) return "warning";
  if (value < 55) return "neutral";
  return "good";
}

export function demoDashboard(): DashboardResponse {
  const sectors = [
    ["Information Technology", 38],
    ["Energy", 44],
    ["Real Estate", 41],
    ["Communication Services", 29],
    ["Consumer Discretionary", 22],
    ["Financials", 24],
    ["Industrials", 27],
    ["Health Care", 19],
    ["Consumer Staples", 33],
    ["Materials", 21],
    ["Utilities", 36],
  ].map(([sector, value]) => ({
    sector: String(sector),
    uptrendPercent: Number(value),
    status: sectorStatus(Number(value)),
  }));

  return {
    asOf: today,
    generatedAt: new Date().toISOString(),
    mode: "demo",
    metrics: [
      {
        key: "market-breadth-8d",
        label: "8D Market Breadth",
        value: 0.576,
        displayValue: "57.6%",
        unit: "%",
        status: "warning",
        summary: "SPY proxy basket remains positive, but participation is thinning.",
        source: "Computed from constituent OHLCV",
        asOf: today,
      },
      {
        key: "uptrend-share",
        label: "Uptrend Share",
        value: 0.243,
        displayValue: "24.3%",
        unit: "%",
        status: "risk",
        summary: "Only a minority of tracked stocks are in a clean rising trend.",
        source: "Computed from 50/200 day moving averages",
        asOf: today,
      },
      {
        key: "distribution-days",
        label: "Distribution Days",
        value: 5,
        displayValue: "5",
        status: "risk",
        summary: "A rolling 25-trading-day count at 5 is a serious pressure zone.",
        source: "SPY and QQQ OHLCV",
        asOf: today,
      },
      {
        key: "xly-xlp-cross",
        label: "XLY / XLP Regime",
        value: -1,
        displayValue: "Risk-off",
        status: "warning",
        summary: "Discretionary vs staples ratio has moved below its slow trend.",
        source: "XLY and XLP close prices",
        asOf: today,
      },
      {
        key: "ai-dispersion",
        label: "AI Theme Dispersion",
        value: 0.041,
        displayValue: "4.1%",
        unit: "%",
        status: "warning",
        summary: "The watchlist is splitting into winners and laggards.",
        source: "AI watchlist returns",
        asOf: today,
      },
      {
        key: "margin-debt-yoy",
        label: "FINRA Margin Debt YoY",
        value: 0.3869,
        displayValue: "38.7%",
        unit: "%",
        status: "risk",
        summary: "Customer debit balances are rising much faster than normal.",
        source: "FINRA Margin Statistics",
        asOf: "2026-03-31",
      },
      {
        key: "cboe-put-call",
        label: "CBOE Put/Call",
        value: 0.62,
        displayValue: "0.62",
        status: "warning",
        summary: "Equity put/call remains low enough to flag complacency.",
        source: "CBOE U.S. Options Market Statistics",
        asOf: today,
      },
    ],
    series: [
      {
        key: "market-breadth-8d",
        label: "8D Market Breadth",
        unit: "%",
        points: pointSeries(8, [64, 62, 65, 61, 58, 59, 57.6, 56, 58, 57.6]),
      },
      {
        key: "distribution-days",
        label: "Distribution Days",
        points: pointSeries(8, [1, 1, 2, 2, 3, 3, 4, 4, 5, 5]),
      },
      {
        key: "xly-xlp-ratio",
        label: "XLY / XLP Ratio",
        points: pointSeries(8, [2.43, 2.42, 2.4, 2.39, 2.37, 2.34, 2.32, 2.31, 2.29, 2.28]),
      },
      {
        key: "ai-dispersion",
        label: "AI Watchlist Dispersion",
        unit: "%",
        points: pointSeries(8, [2.1, 2.4, 2.5, 2.9, 3.2, 3.6, 3.8, 4.0, 4.2, 4.1]),
      },
    ],
    sectors,
    alerts: [
      {
        id: "distribution-days",
        severity: "risk",
        title: "Distribution pressure is elevated",
        message: "The rolling count reached 5. Treat new index highs as fragile until volume confirms broad participation.",
        asOf: today,
      },
      {
        id: "xly-xlp-cross",
        severity: "warning",
        title: "Defensive rotation is active",
        message: "The XLY/XLP ratio is below its slow moving average, indicating risk appetite is fading.",
        asOf: today,
      },
    ],
    sources: [
      {
        name: "FINRA Margin Statistics",
        url: "https://www.finra.org/rules-guidance/key-topics/margin-accounts/margin-statistics",
        cadence: "Monthly",
        note: "Official margin debit and free credit balance table.",
      },
      {
        name: "CBOE Market Statistics",
        url: "https://www.cboe.com/us/options/market_statistics/market/",
        cadence: "Daily / intraday",
        note: "Put/call ratio and U.S. options volume statistics.",
      },
      {
        name: "Polygon.io or Alpha Vantage",
        url: "https://polygon.io/docs/rest/stocks/aggregates/custom-bars",
        cadence: "Daily",
        note: "OHLCV bars used to compute breadth, trends, and ratio signals.",
      },
    ],
    officialSignals: [
      {
        key: "official-finra-margin-debt",
        title: "FINRA Margin Debt",
        displayValue: "$1.22T",
        status: "warning",
        summary: "Demo baseline for customer debit balances in securities margin accounts; live adapter reads FINRA's official monthly table.",
        source: "FINRA Margin Statistics",
        asOf: "2026-03-31",
        cadence: "Monthly",
        url: "https://www.finra.org/rules-guidance/key-topics/margin-accounts/margin-statistics",
      },
      {
        key: "official-cboe-put-call",
        title: "CBOE Equity Put/Call",
        displayValue: "0.54",
        status: "warning",
        summary: "Demo baseline for equity option put/call ratio; live adapter reads Cboe's daily market statistics page.",
        source: "Cboe Daily Market Statistics",
        asOf: today,
        cadence: "Daily",
        url: "https://www.cboe.com/markets/us/options/market-statistics/daily/",
      },
      {
        key: "official-fred-stress",
        title: "FRED Financial Stress",
        displayValue: "Key required",
        status: "neutral",
        summary: "Set FRED_API_KEY to pull the latest STLFSI4 financial stress observation from FRED.",
        source: "FRED API",
        asOf: today,
        cadence: "Weekly",
        url: "https://fred.stlouisfed.org/docs/api/fred/series/series_observations.html",
      },
      {
        key: "official-sec-filings",
        title: "SEC Filing Pulse",
        displayValue: "Demo",
        status: "neutral",
        summary: "Tracks recent 8-K, 10-Q, and 10-K filings for the AI infrastructure watchlist through SEC EDGAR submissions.",
        source: "SEC EDGAR APIs",
        asOf: today,
        cadence: "Intraday",
        url: "https://www.sec.gov/edgar/sec-api-documentation",
      },
      {
        key: "official-treasury-cash",
        title: "Treasury Cash Balance",
        displayValue: "Demo",
        status: "neutral",
        summary: "Tracks the Treasury General Account closing balance from the Daily Treasury Statement.",
        source: "U.S. Treasury Fiscal Data",
        asOf: today,
        cadence: "Daily",
        url: "https://fiscaldata.treasury.gov/datasets/daily-treasury-statement/",
      },
    ],
  };
}
