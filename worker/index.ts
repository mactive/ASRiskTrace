import { Hono } from "hono";
import { cors } from "hono/cors";
import { z } from "zod";
import { demoDashboard } from "../shared/demo";
import type { DashboardAlert, DashboardResponse, MetricCard, OfficialSignal, Status } from "../shared/types";

type Env = {
  DB?: D1Database;
  ASSETS: Fetcher;
  DATA_MODE?: "demo" | "live";
  MAX_SYMBOLS_PER_RUN?: string;
  POLYGON_API_KEY?: string;
  FRED_API_KEY?: string;
  SEC_USER_AGENT?: string;
  INGEST_TOKEN?: string;
};

type Bar = {
  symbol: string;
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  source: string;
};

type IndicatorRow = {
  key: string;
  as_of: string;
  label: string;
  value: number;
  unit: string | null;
  status: Status;
  summary: string | null;
  source: string | null;
  payload: string;
};

const OFFICIAL_SIGNAL_KEYS = [
  "official-finra-margin-debt",
  "official-cboe-put-call",
  "official-fred-stress",
  "official-sec-filings",
  "official-treasury-cash",
];

const DEFAULT_BREADTH_SYMBOLS = [
  "AAPL",
  "MSFT",
  "NVDA",
  "AMZN",
  "GOOGL",
  "META",
  "AVGO",
  "TSLA",
  "JPM",
  "LLY",
  "XOM",
  "UNH",
  "HD",
  "PG",
  "COST",
  "AMD",
  "ORCL",
  "NFLX",
  "CRM",
  "ADBE",
];

const ETF_SYMBOLS = ["SPY", "QQQ", "XLY", "XLP"];
const AI_WATCHLIST = ["GOOGL", "AMZN", "MSFT", "META", "NVDA", "AMD", "AVGO", "ORCL", "PLTR", "TSM"];
const SEC_WATCHLIST = [
  ["MSFT", "0000789019"],
  ["NVDA", "0001045810"],
  ["ORCL", "0001341439"],
  ["AMZN", "0001018724"],
  ["META", "0001326801"],
  ["GOOGL", "0001652044"],
  ["AMD", "0000002488"],
  ["DIS", "0001744489"],
] as const;

const app = new Hono<{ Bindings: Env }>();

app.use("/api/*", cors());

app.get("/api/health", (c) =>
  c.json({
    ok: true,
    service: "as-risk-trace",
    generatedAt: new Date().toISOString(),
  }),
);

app.get("/api/dashboard", async (c) => {
  const dashboard = await loadDashboard(c.env);
  return c.json(dashboard);
});

app.post("/api/ingest", async (c) => {
  if (c.env.INGEST_TOKEN) {
    const auth = c.req.header("authorization") ?? "";
    if (auth !== `Bearer ${c.env.INGEST_TOKEN}`) {
      return c.json({ error: "unauthorized" }, 401);
    }
  }

  c.executionCtx.waitUntil(runIngestion(c.env, "manual"));
  return c.json(
    {
      ok: true,
      accepted: true,
      message: "Ingestion started in the background. Check /api/ingestion-runs for status.",
    },
    202,
  );
});

app.get("/api/ingestion-runs", async (c) => {
  if (!c.env.DB) return c.json({ runs: [] });

  const rows = await c.env.DB.prepare(
    `SELECT id, started_at, finished_at, status, message
     FROM ingestion_runs
     ORDER BY id DESC
     LIMIT 10`,
  ).all();

  return c.json({ runs: rows.results });
});

app.get("*", (c) => c.env.ASSETS.fetch(c.req.raw));

export default {
  fetch: app.fetch,
  async scheduled(_controller: ScheduledController, env: Env, _ctx: ExecutionContext) {
    await runIngestion(env, "scheduled");
  },
};

async function loadDashboard(env: Env): Promise<DashboardResponse> {
  if (!env.DB) return demoDashboard();

  try {
    const rows = await env.DB.prepare(
      `SELECT key, as_of, label, value, unit, status, summary, source, payload
       FROM indicators
       WHERE key NOT LIKE 'official-%'
       AND (key, as_of) IN (
         SELECT key, MAX(as_of) FROM indicators WHERE key NOT LIKE 'official-%' GROUP BY key
       )
       ORDER BY key`,
    ).all<IndicatorRow>();
    const officialRows = await env.DB.prepare(
      `SELECT key, as_of, label, value, unit, status, summary, source, payload
       FROM indicators
       WHERE (key, as_of) IN (
         SELECT key, MAX(as_of) FROM indicators WHERE key LIKE 'official-%' GROUP BY key
       )
       ORDER BY key`,
    ).all<IndicatorRow>();
    const officialSignals = mergeOfficialSignals(demoDashboard().officialSignals, officialRows.results.map(rowToOfficialSignal));

    if (!rows.results.length) {
      const fallback = demoDashboard();
      if (env.DATA_MODE !== "live") return fallback;

      return {
        ...fallback,
        mode: "live",
        officialSignals,
        alerts: [
          {
            id: "live-ingestion-pending",
            severity: "warning",
            title: "Live ingestion is still warming up",
            message: "No computed live indicators are available yet. Trigger ingestion a few times or wait for the scheduled runs to populate D1.",
            asOf: fallback.asOf,
          },
          ...fallback.alerts,
        ],
      };
    }

    const metricRows = rows.results.map(rowToMetric);
    const latestAsOf = maxDate(metricRows.map((metric) => metric.asOf)) ?? metricRows[0]?.asOf;
    const alerts = await loadAlerts(env.DB);
    const freshnessAlert = buildFreshnessAlert(latestAsOf);
    const base = demoDashboard();

    return {
      ...base,
      asOf: latestAsOf ?? base.asOf,
      generatedAt: new Date().toISOString(),
      mode: env.DATA_MODE === "live" ? "live" : "demo",
      metrics: mergeMetrics(base.metrics, metricRows),
      officialSignals,
      alerts: freshnessAlert ? [freshnessAlert, ...(alerts.length ? alerts : base.alerts)] : alerts.length ? alerts : base.alerts,
    };
  } catch (error) {
    console.error("Failed to load dashboard", error);
    return demoDashboard();
  }
}

async function loadAlerts(db: D1Database): Promise<DashboardAlert[]> {
  const rows = await db
    .prepare(
      `SELECT id, key, as_of, severity, title, message
       FROM alerts
       ORDER BY created_at DESC
       LIMIT 8`,
    )
    .all<{
      id: number;
      key: string;
      as_of: string;
      severity: "info" | "warning" | "risk";
      title: string;
      message: string;
    }>();

  return rows.results.map((row) => ({
    id: `${row.key}-${row.id}`,
    severity: row.severity,
    title: row.title,
    message: row.message,
    asOf: row.as_of,
  }));
}

function mergeMetrics(base: MetricCard[], live: MetricCard[]) {
  const byKey = new Map(base.map((metric) => [metric.key, metric]));
  for (const metric of live) byKey.set(metric.key, metric);
  return Array.from(byKey.values());
}

function maxDate(values: string[]) {
  return values.filter(Boolean).sort().at(-1);
}

function buildFreshnessAlert(asOf?: string): DashboardAlert | null {
  if (!asOf) return null;
  const expected = expectedLatestMarketDate(new Date());
  if (asOf >= expected) return null;

  return {
    id: "data-stale",
    severity: "warning",
    title: "Live data is behind the latest market session",
    message: `Latest computed indicator date is ${asOf}; expected ${expected}. This usually means Polygon daily bars are delayed or the batch ingestion has not completed all symbols yet.`,
    asOf,
  };
}

function expectedLatestMarketDate(now: Date) {
  const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const day = date.getUTCDay();
  const hour = now.getUTCHours();

  if (day === 0) {
    date.setUTCDate(date.getUTCDate() - 2);
  } else if (day === 1 && hour < 22) {
    date.setUTCDate(date.getUTCDate() - 3);
  } else if (day >= 2 && day <= 5 && hour < 22) {
    date.setUTCDate(date.getUTCDate() - 1);
  } else if (day === 6) {
    date.setUTCDate(date.getUTCDate() - 1);
  }

  return isoDate(date);
}

function rowToMetric(row: IndicatorRow): MetricCard {
  const payload = safeJson(row.payload);
  return {
    key: row.key,
    label: row.label,
    value: row.value,
    displayValue: payload.displayValue ?? formatValue(row.value, row.unit),
    unit: row.unit ?? undefined,
    status: row.status,
    summary: row.summary ?? "",
    source: row.source ?? "Computed",
    asOf: row.as_of,
  };
}

function rowToOfficialSignal(row: IndicatorRow): OfficialSignal {
  const payload = safeJson(row.payload);
  return {
    key: row.key,
    title: row.label,
    displayValue: payload.displayValue ?? formatValue(row.value, row.unit),
    status: row.status,
    summary: row.summary ?? "",
    source: row.source ?? "Official source",
    asOf: row.as_of,
    cadence: payload.cadence ?? "Ad hoc",
    url: payload.url ?? "",
  };
}

function mergeOfficialSignals(base: OfficialSignal[], live: OfficialSignal[]) {
  const byKey = new Map(base.map((signal) => [signal.key, signal]));
  for (const signal of live) byKey.set(signal.key, signal);
  return OFFICIAL_SIGNAL_KEYS.map((key) => byKey.get(key)).filter(Boolean) as OfficialSignal[];
}

function safeJson(input: string): Record<string, string> {
  try {
    return JSON.parse(input) as Record<string, string>;
  } catch {
    return {};
  }
}

function formatValue(value: number, unit: string | null) {
  if (unit === "%") return `${(value * 100).toFixed(1)}%`;
  return Number.isInteger(value) ? String(value) : value.toFixed(2);
}

export async function runIngestion(env: Env, trigger: "manual" | "scheduled") {
  if (!env.DB) return { ok: false, trigger, message: "D1 binding is not configured" };

  const run = await env.DB.prepare(`INSERT INTO ingestion_runs(status, message) VALUES (?, ?)`)
    .bind("running", trigger)
    .run();
  const runId = run.meta.last_row_id;

  try {
    await seedInstruments(env.DB);

    if (env.DATA_MODE !== "live" || !env.POLYGON_API_KEY) {
      await seedDemoIndicators(env.DB);
      await seedDemoOfficialSignals(env.DB);
      await finishRun(env.DB, runId, "ok", "Seeded demo indicators. Set DATA_MODE=live and POLYGON_API_KEY for live OHLCV ingestion.");
      return { ok: true, trigger, mode: "demo" };
    }

    const symbols = unique([...ETF_SYMBOLS, ...AI_WATCHLIST, ...DEFAULT_BREADTH_SYMBOLS]);
    const maxSymbols = Number.parseInt(env.MAX_SYMBOLS_PER_RUN ?? "4", 10);
    const symbolBatch = await selectSymbolBatch(env.DB, symbols, Number.isFinite(maxSymbols) ? maxSymbols : 4);
    const end = new Date();
    const start = new Date(end);
    start.setUTCDate(start.getUTCDate() - 340);

    const fetched: string[] = [];
    const skipped: string[] = [];
    for (const symbol of symbolBatch) {
      try {
        const bars = await fetchPolygonDailyBars(symbol, isoDate(start), isoDate(end), env.POLYGON_API_KEY);
        await upsertBars(env.DB, bars);
        fetched.push(symbol);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (message.includes("429")) {
          skipped.push(symbol);
          break;
        }
        throw error;
      }
    }

    await computeAndStoreIndicators(env.DB);
    await fetchAndStoreOfficialSignals(env);
    const status = skipped.length ? "partial" : "ok";
    const message = skipped.length
      ? `Updated ${fetched.join(", ") || "no symbols"}; hit Polygon rate limit at ${skipped[0]}. Try again after one minute.`
      : `Updated ${fetched.join(", ")} from Polygon.`;
    await finishRun(env.DB, runId, status, message);
    return { ok: true, trigger, mode: "live", status, fetched, skipped };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await finishRun(env.DB, runId, "error", message);
    return { ok: false, trigger, message };
  }
}

async function finishRun(db: D1Database, runId: number, status: string, message: string) {
  await db
    .prepare(`UPDATE ingestion_runs SET status = ?, message = ?, finished_at = CURRENT_TIMESTAMP WHERE id = ?`)
    .bind(status, message, runId)
    .run();
}

async function seedInstruments(db: D1Database) {
  const rows = [
    ["SPY", "SPDR S&P 500 ETF Trust", "etf", "Index Proxy", "Broad Market"],
    ["QQQ", "Invesco QQQ Trust", "etf", "Index Proxy", "Technology"],
    ["XLY", "Consumer Discretionary Select Sector SPDR", "etf", "Macro Regime", "Consumer Discretionary"],
    ["XLP", "Consumer Staples Select Sector SPDR", "etf", "Macro Regime", "Consumer Staples"],
    ...DEFAULT_BREADTH_SYMBOLS.map((symbol) => [symbol, symbol, "stock", "Breadth Basket", null]),
    ...AI_WATCHLIST.map((symbol) => [symbol, symbol, "stock", "AI Watchlist", null]),
  ];

  const statement = db.prepare(
    `INSERT INTO instruments(symbol, name, asset_type, group_name, sector, source)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(symbol) DO UPDATE SET
       name = excluded.name,
       asset_type = excluded.asset_type,
       group_name = excluded.group_name,
       sector = excluded.sector,
       source = excluded.source,
       updated_at = CURRENT_TIMESTAMP`,
  );

  await db.batch(rows.map((row) => statement.bind(row[0], row[1], row[2], row[3], row[4], "seed")));
}

async function seedDemoIndicators(db: D1Database) {
  const dashboard = demoDashboard();
  await db.batch(
    dashboard.metrics.map((metric) =>
      db
        .prepare(
          `INSERT INTO indicators(key, as_of, label, value, unit, status, summary, source, payload)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(key, as_of) DO UPDATE SET
             label = excluded.label,
             value = excluded.value,
             unit = excluded.unit,
             status = excluded.status,
             summary = excluded.summary,
             source = excluded.source,
             payload = excluded.payload,
             updated_at = CURRENT_TIMESTAMP`,
        )
        .bind(
          metric.key,
          metric.asOf,
          metric.label,
          metric.value,
          metric.unit ?? null,
          metric.status,
          metric.summary,
          metric.source,
          JSON.stringify({ displayValue: metric.displayValue }),
        ),
    ),
  );

  await db.prepare(`DELETE FROM alerts`).run();
  await db.batch(
    dashboard.alerts.map((alert) =>
      db
        .prepare(`INSERT INTO alerts(key, as_of, severity, title, message) VALUES (?, ?, ?, ?, ?)`)
        .bind(alert.id, alert.asOf, alert.severity, alert.title, alert.message),
    ),
  );
}

async function seedDemoOfficialSignals(db: D1Database) {
  await storeOfficialSignals(db, demoDashboard().officialSignals);
}

async function fetchPolygonDailyBars(symbol: string, from: string, to: string, apiKey: string): Promise<Bar[]> {
  const url = new URL(`https://api.polygon.io/v2/aggs/ticker/${symbol}/range/1/day/${from}/${to}`);
  url.searchParams.set("adjusted", "true");
  url.searchParams.set("sort", "asc");
  url.searchParams.set("limit", "50000");
  url.searchParams.set("apiKey", apiKey);

  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Polygon ${symbol} failed: ${response.status}`);
  }

  const schema = z.object({
    results: z
      .array(
        z.object({
          t: z.number(),
          o: z.number(),
          h: z.number(),
          l: z.number(),
          c: z.number(),
          v: z.number(),
        }),
      )
      .default([]),
  });
  const payload = schema.parse(await response.json());

  return payload.results.map((bar) => ({
    symbol,
    date: isoDate(new Date(bar.t)),
    open: bar.o,
    high: bar.h,
    low: bar.l,
    close: bar.c,
    volume: bar.v,
    source: "polygon",
  }));
}

async function upsertBars(db: D1Database, bars: Bar[]) {
  if (!bars.length) return;

  const statement = db.prepare(
    `INSERT INTO bars(symbol, date, open, high, low, close, volume, source)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(symbol, date) DO UPDATE SET
       open = excluded.open,
       high = excluded.high,
       low = excluded.low,
       close = excluded.close,
       volume = excluded.volume,
       source = excluded.source`,
  );

  for (let index = 0; index < bars.length; index += 50) {
    const chunk = bars.slice(index, index + 50);
    await db.batch(chunk.map((bar) => statement.bind(bar.symbol, bar.date, bar.open, bar.high, bar.low, bar.close, bar.volume, bar.source)));
  }
}

async function computeAndStoreIndicators(db: D1Database) {
  const breadth = await computeBreadth(db, DEFAULT_BREADTH_SYMBOLS, 8);
  const uptrend = await computeUptrendShare(db, DEFAULT_BREADTH_SYMBOLS);
  const distribution = await computeDistributionDays(db, "SPY");
  const regime = await computeXlyXlpRegime(db);
  const dispersion = await computeThemeDispersion(db, AI_WATCHLIST);

  const metrics = [breadth, uptrend, distribution, regime, dispersion].filter(Boolean) as MetricCard[];
  if (!metrics.length) return;

  await db.batch(
    metrics.map((metric) =>
      db
        .prepare(
          `INSERT INTO indicators(key, as_of, label, value, unit, status, summary, source, payload)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(key, as_of) DO UPDATE SET
             label = excluded.label,
             value = excluded.value,
             unit = excluded.unit,
             status = excluded.status,
             summary = excluded.summary,
             source = excluded.source,
             payload = excluded.payload,
             updated_at = CURRENT_TIMESTAMP`,
        )
        .bind(
          metric.key,
          metric.asOf,
          metric.label,
          metric.value,
          metric.unit ?? null,
          metric.status,
          metric.summary,
          metric.source,
          JSON.stringify({ displayValue: metric.displayValue }),
        ),
    ),
  );

  await refreshAlerts(db, metrics);
}

async function refreshAlerts(db: D1Database, metrics: MetricCard[]) {
  await db.prepare(`DELETE FROM alerts`).run();
  const alerts = metrics
    .filter((metric) => metric.status === "risk" || metric.status === "warning")
    .map((metric) => ({
      key: metric.key,
      asOf: metric.asOf,
      severity: metric.status === "risk" ? "risk" : "warning",
      title: metric.label,
      message: metric.summary,
    }));

  if (!alerts.length) return;
  await db.batch(
    alerts.map((alert) =>
      db
        .prepare(`INSERT INTO alerts(key, as_of, severity, title, message) VALUES (?, ?, ?, ?, ?)`)
        .bind(alert.key, alert.asOf, alert.severity, alert.title, alert.message),
    ),
  );
}

async function fetchAndStoreOfficialSignals(env: Env) {
  if (!env.DB) return;
  const fallback = demoDashboard().officialSignals;
  const fetchers = [
    fetchFinraMarginDebtSignal(),
    fetchCboePutCallSignal(),
    fetchFredStressSignal(env.FRED_API_KEY),
    fetchSecFilingPulseSignal(env.SEC_USER_AGENT),
    fetchTreasuryCashSignal(),
  ];
  const results = await Promise.allSettled(fetchers);
  const signals = results.map((result, index) => (result.status === "fulfilled" ? result.value : fallback[index]));
  await storeOfficialSignals(env.DB, signals);
}

async function storeOfficialSignals(db: D1Database, signals: OfficialSignal[]) {
  await db.batch(
    signals.map((signal) =>
      db
        .prepare(
          `INSERT INTO indicators(key, as_of, label, value, unit, status, summary, source, payload)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(key, as_of) DO UPDATE SET
             label = excluded.label,
             value = excluded.value,
             unit = excluded.unit,
             status = excluded.status,
             summary = excluded.summary,
             source = excluded.source,
             payload = excluded.payload,
             updated_at = CURRENT_TIMESTAMP`,
        )
        .bind(
          signal.key,
          signal.asOf,
          signal.title,
          displayValueToNumber(signal.displayValue),
          null,
          signal.status,
          signal.summary,
          signal.source,
          JSON.stringify({
            cadence: signal.cadence,
            displayValue: signal.displayValue,
            url: signal.url,
          }),
        ),
    ),
  );
}

async function fetchFinraMarginDebtSignal(): Promise<OfficialSignal> {
  const url = "https://www.finra.org/rules-guidance/key-topics/margin-accounts/margin-statistics";
  const response = await fetch(url);
  if (!response.ok) throw new Error(`FINRA failed: ${response.status}`);
  const rows = parseFinraRows(await response.text());
  if (!rows.length) throw new Error("FINRA margin row not found");
  const latest = rows[0];
  const previousYear = rows.find((row) => row.month === latest.month && row.year === latest.year - 1);
  const yoy = previousYear ? latest.debit / previousYear.debit - 1 : null;
  const status: Status = yoy == null ? "neutral" : yoy > 0.3 ? "risk" : yoy > 0.15 ? "warning" : "neutral";

  return {
    key: "official-finra-margin-debt",
    title: "FINRA Margin Debt",
    displayValue: `$${(latest.debit / 1_000_000).toFixed(2)}T`,
    status,
    summary:
      yoy == null
        ? "Latest official customer debit balance from FINRA's monthly margin statistics."
        : `Customer debit balances are ${(yoy * 100).toFixed(1)}% higher than the same month last year.`,
    source: "FINRA Margin Statistics",
    asOf: endOfMonthIso(latest.year, latest.monthIndex),
    cadence: "Monthly",
    url,
  };
}

function parseFinraRows(html: string) {
  const text = html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");
  const pattern = /\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)-(\d{2})\s+([\d,]+)\s+([\d,]+)\s+([\d,]+)/g;
  const rows: Array<{ month: string; monthIndex: number; year: number; debit: number }> = [];
  const monthIndexes: Record<string, number> = {
    Jan: 0,
    Feb: 1,
    Mar: 2,
    Apr: 3,
    May: 4,
    Jun: 5,
    Jul: 6,
    Aug: 7,
    Sep: 8,
    Oct: 9,
    Nov: 10,
    Dec: 11,
  };
  for (const match of text.matchAll(pattern)) {
    rows.push({
      month: match[1],
      monthIndex: monthIndexes[match[1]],
      year: 2000 + Number(match[2]),
      debit: Number(match[3].replaceAll(",", "")),
    });
  }
  return rows;
}

async function fetchCboePutCallSignal(): Promise<OfficialSignal> {
  const url = "https://www.cboe.com/markets/us/options/market-statistics/daily/";
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Cboe failed: ${response.status}`);
  const text = (await response.text()).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");
  const match = text.match(/EQUITY PUT\/CALL RATIO\s+([0-9.]+)/);
  if (!match) throw new Error("Cboe equity put/call ratio not found");
  const value = Number(match[1]);
  const status: Status = value < 0.55 ? "warning" : value < 0.7 ? "neutral" : "good";
  return {
    key: "official-cboe-put-call",
    title: "CBOE Equity Put/Call",
    displayValue: value.toFixed(2),
    status,
    summary: `Latest official equity put/call ratio is ${value.toFixed(2)} from Cboe's daily market statistics.`,
    source: "Cboe Daily Market Statistics",
    asOf: expectedLatestMarketDate(new Date()),
    cadence: "Daily",
    url,
  };
}

async function fetchFredStressSignal(apiKey?: string): Promise<OfficialSignal> {
  const url = "https://fred.stlouisfed.org/docs/api/fred/series/series_observations.html";
  if (!apiKey) {
    return {
      key: "official-fred-stress",
      title: "FRED Financial Stress",
      displayValue: "Key required",
      status: "neutral",
      summary: "Set FRED_API_KEY to fetch STLFSI4 through the official FRED API.",
      source: "FRED API",
      asOf: isoDate(new Date()),
      cadence: "Weekly",
      url,
    };
  }
  const request = new URL("https://api.stlouisfed.org/fred/series/observations");
  request.searchParams.set("series_id", "STLFSI4");
  request.searchParams.set("api_key", apiKey);
  request.searchParams.set("file_type", "json");
  request.searchParams.set("sort_order", "desc");
  request.searchParams.set("limit", "1");
  const response = await fetch(request.toString());
  if (!response.ok) throw new Error(`FRED failed: ${response.status}`);
  const schema = z.object({ observations: z.array(z.object({ date: z.string(), value: z.string() })) });
  const observation = schema.parse(await response.json()).observations[0];
  if (!observation || observation.value === ".") throw new Error("FRED observation missing");
  const value = Number(observation.value);
  const status: Status = value > 1 ? "risk" : value > 0.5 ? "warning" : "neutral";
  return {
    key: "official-fred-stress",
    title: "FRED Financial Stress",
    displayValue: value.toFixed(2),
    status,
    summary: `Latest STLFSI4 financial stress observation from FRED is ${value.toFixed(2)}.`,
    source: "FRED API",
    asOf: observation.date,
    cadence: "Weekly",
    url,
  };
}

async function fetchSecFilingPulseSignal(userAgent?: string): Promise<OfficialSignal> {
  const filings: Array<{ ticker: string; form: string; date: string }> = [];
  const headers = { "User-Agent": userAgent ?? "ASRiskTrace/0.1 contact@example.com", Accept: "application/json" };
  const cutoff = new Date();
  cutoff.setUTCDate(cutoff.getUTCDate() - 7);

  for (const [ticker, cik] of SEC_WATCHLIST) {
    const response = await fetch(`https://data.sec.gov/submissions/CIK${cik}.json`, { headers });
    if (!response.ok) continue;
    const schema = z.object({
      filings: z.object({
        recent: z.object({
          form: z.array(z.string()),
          filingDate: z.array(z.string()),
        }),
      }),
    });
    const recent = schema.parse(await response.json()).filings.recent;
    for (let index = 0; index < recent.form.length; index += 1) {
      const form = recent.form[index];
      const date = recent.filingDate[index];
      if (!["8-K", "10-Q", "10-K"].includes(form)) continue;
      if (new Date(`${date}T00:00:00Z`) < cutoff) continue;
      filings.push({ ticker, form, date });
    }
  }

  const latest = filings.sort((left, right) => right.date.localeCompare(left.date))[0];
  const count = filings.length;
  return {
    key: "official-sec-filings",
    title: "SEC Filing Pulse",
    displayValue: String(count),
    status: count >= 5 ? "warning" : "neutral",
    summary: latest ? `${count} recent AI watchlist filings; latest is ${latest.ticker} ${latest.form} on ${latest.date}.` : "No recent 8-K, 10-Q, or 10-K filings found for the AI watchlist in the last 7 days.",
    source: "SEC EDGAR APIs",
    asOf: latest?.date ?? isoDate(new Date()),
    cadence: "Intraday",
    url: "https://www.sec.gov/edgar/sec-api-documentation",
  };
}

async function fetchTreasuryCashSignal(): Promise<OfficialSignal> {
  const url = new URL("https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v1/accounting/dts/operating_cash_balance");
  url.searchParams.set("fields", "record_date,account_type,close_today_bal");
  url.searchParams.set("filter", "account_type:eq:Treasury General Account (TGA)");
  url.searchParams.set("sort", "-record_date");
  url.searchParams.set("page[size]", "1");
  const response = await fetch(url.toString());
  if (!response.ok) throw new Error(`Treasury failed: ${response.status}`);
  const schema = z.object({
    data: z.array(
      z.object({
        record_date: z.string(),
        close_today_bal: z.string(),
      }),
    ),
  });
  const row = schema.parse(await response.json()).data[0];
  if (!row) throw new Error("Treasury cash row missing");
  const balanceMillions = Number(row.close_today_bal.replaceAll(",", ""));
  return {
    key: "official-treasury-cash",
    title: "Treasury Cash Balance",
    displayValue: `$${(balanceMillions / 1_000).toFixed(0)}B`,
    status: "neutral",
    summary: `Treasury General Account closing balance from the Daily Treasury Statement is $${(balanceMillions / 1_000).toFixed(0)}B.`,
    source: "U.S. Treasury Fiscal Data",
    asOf: row.record_date,
    cadence: "Daily",
    url: "https://fiscaldata.treasury.gov/datasets/daily-treasury-statement/",
  };
}

function displayValueToNumber(value: string) {
  const numeric = Number(value.replace(/[$,TB]/g, ""));
  return Number.isFinite(numeric) ? numeric : 0;
}

async function computeBreadth(db: D1Database, symbols: string[], period: number): Promise<MetricCard | null> {
  let total = 0;
  let above = 0;
  let asOf = "";

  for (const symbol of symbols) {
    const bars = await loadBars(db, symbol, period + 3);
    if (bars.length < period) continue;
    const latest = bars[bars.length - 1];
    const average = sma(
      bars.slice(-period).map((bar) => bar.close),
      period,
    );
    total += 1;
    if (latest.close > average) above += 1;
    asOf = latest.date;
  }

  if (!total) return null;
  const value = above / total;
  return {
    key: "market-breadth-8d",
    label: "8D Market Breadth",
    value,
    displayValue: `${(value * 100).toFixed(1)}%`,
    unit: "%",
    status: value < 0.55 ? "risk" : value < 0.65 ? "warning" : "neutral",
    summary: `${above}/${total} tracked stocks are above their 8-day moving average.`,
    source: "Polygon OHLCV",
    asOf,
  };
}

async function computeUptrendShare(db: D1Database, symbols: string[]): Promise<MetricCard | null> {
  let total = 0;
  let up = 0;
  let asOf = "";

  for (const symbol of symbols) {
    const bars = await loadBars(db, symbol, 220);
    if (bars.length < 200) continue;
    const closes = bars.map((bar) => bar.close);
    const latest = bars[bars.length - 1];
    const sma50 = sma(closes.slice(-50), 50);
    const sma200 = sma(closes.slice(-200), 200);
    total += 1;
    if (latest.close > sma50 && sma50 > sma200) up += 1;
    asOf = latest.date;
  }

  if (!total) return null;
  const value = up / total;
  return {
    key: "uptrend-share",
    label: "Uptrend Share",
    value,
    displayValue: `${(value * 100).toFixed(1)}%`,
    unit: "%",
    status: value < 0.3 ? "risk" : value < 0.45 ? "warning" : "neutral",
    summary: `${up}/${total} tracked stocks are in a 50/200-day uptrend.`,
    source: "Polygon OHLCV",
    asOf,
  };
}

async function computeDistributionDays(db: D1Database, symbol: string): Promise<MetricCard | null> {
  const bars = await loadBars(db, symbol, 35);
  if (bars.length < 26) return null;
  const window = bars.slice(-26);
  let count = 0;
  for (let index = 1; index < window.length; index += 1) {
    const prev = window[index - 1];
    const current = window[index];
    if (current.close < prev.close && current.volume > prev.volume) count += 1;
  }

  const asOf = window[window.length - 1].date;
  return {
    key: "distribution-days",
    label: "Distribution Days",
    value: count,
    displayValue: String(count),
    status: count >= 5 ? "risk" : count >= 3 ? "warning" : "neutral",
    summary: `${symbol} has ${count} down-on-higher-volume sessions in the last 25 trading days.`,
    source: `${symbol} OHLCV`,
    asOf,
  };
}

async function computeXlyXlpRegime(db: D1Database): Promise<MetricCard | null> {
  const xly = await loadBars(db, "XLY", 80);
  const xlp = await loadBars(db, "XLP", 80);
  const length = Math.min(xly.length, xlp.length);
  if (length < 50) return null;
  const ratios = xly.slice(-length).map((bar, index) => bar.close / xlp.slice(-length)[index].close);
  const fast = sma(ratios.slice(-20), 20);
  const slow = sma(ratios.slice(-50), 50);
  const riskOff = fast < slow;
  const latest = ratios[ratios.length - 1];
  const asOf = xly[xly.length - 1].date;

  return {
    key: "xly-xlp-cross",
    label: "XLY / XLP Regime",
    value: riskOff ? -1 : 1,
    displayValue: riskOff ? "Risk-off" : "Risk-on",
    status: riskOff ? "warning" : "neutral",
    summary: `Latest ratio ${latest.toFixed(2)}; 20-day average is ${riskOff ? "below" : "above"} the 50-day average.`,
    source: "XLY and XLP OHLCV",
    asOf,
  };
}

async function computeThemeDispersion(db: D1Database, symbols: string[]): Promise<MetricCard | null> {
  const returns: number[] = [];
  let asOf = "";

  for (const symbol of symbols) {
    const bars = await loadBars(db, symbol, 7);
    if (bars.length < 6) continue;
    const latest = bars[bars.length - 1];
    const prev = bars[bars.length - 6];
    returns.push(latest.close / prev.close - 1);
    asOf = latest.date;
  }

  if (returns.length < 3) return null;
  const average = returns.reduce((sum, value) => sum + value, 0) / returns.length;
  const variance = returns.reduce((sum, value) => sum + (value - average) ** 2, 0) / returns.length;
  const dispersion = Math.sqrt(variance);

  return {
    key: "ai-dispersion",
    label: "AI Theme Dispersion",
    value: dispersion,
    displayValue: `${(dispersion * 100).toFixed(1)}%`,
    unit: "%",
    status: dispersion > 0.045 ? "risk" : dispersion > 0.03 ? "warning" : "neutral",
    summary: `5-day return dispersion across ${returns.length} AI watchlist names.`,
    source: "AI watchlist OHLCV",
    asOf,
  };
}

async function loadBars(db: D1Database, symbol: string, limit: number): Promise<Bar[]> {
  const rows = await db
    .prepare(
      `SELECT symbol, date, open, high, low, close, volume, source
       FROM bars
       WHERE symbol = ?
       ORDER BY date DESC
       LIMIT ?`,
    )
    .bind(symbol, limit)
    .all<Bar>();

  return rows.results.reverse();
}

function sma(values: number[], period: number) {
  return values.slice(-period).reduce((sum, value) => sum + value, 0) / period;
}

function unique(values: string[]) {
  return Array.from(new Set(values));
}

async function selectSymbolBatch(db: D1Database, symbols: string[], maxSymbols: number) {
  const safeMax = Math.max(1, Math.min(maxSymbols, symbols.length));
  const latestDates = new Map<string, string | null>();

  for (const symbol of symbols) {
    const row = await db
      .prepare(`SELECT MAX(date) AS latest FROM bars WHERE symbol = ?`)
      .bind(symbol)
      .first<{ latest: string | null }>();
    latestDates.set(symbol, row?.latest ?? null);
  }

  return [...symbols]
    .sort((left, right) => {
      const leftDate = latestDates.get(left);
      const rightDate = latestDates.get(right);
      if (!leftDate && rightDate) return -1;
      if (leftDate && !rightDate) return 1;
      if (!leftDate && !rightDate) return symbols.indexOf(left) - symbols.indexOf(right);
      return String(leftDate).localeCompare(String(rightDate));
    })
    .slice(0, safeMax);
}

function isoDate(date: Date) {
  return date.toISOString().slice(0, 10);
}

function endOfMonthIso(year: number, monthIndex: number) {
  return isoDate(new Date(Date.UTC(year, monthIndex + 1, 0)));
}
