import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowDownRight,
  BarChart3,
  CalendarClock,
  Database,
  FileSearch,
  Gauge,
  RefreshCw,
  ShieldAlert,
  TrendingUp,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { demoDashboard } from "../shared/demo";
import type { ChartSeries, DashboardResponse, MetricCard, OfficialSignal, Status } from "../shared/types";

const OpenAiEcoPage = lazy(() => import("./OpenAiEcoPage").then((module) => ({ default: module.OpenAiEcoPage })));

const statusLabels: Record<Status, string> = {
  good: "健康 / Constructive",
  neutral: "中性 / Neutral",
  warning: "谨慎 / Caution",
  risk: "风险 / Risk",
};

const statusIcons: Record<Status, JSX.Element> = {
  good: <TrendingUp size={16} />,
  neutral: <Gauge size={16} />,
  warning: <AlertTriangle size={16} />,
  risk: <ShieldAlert size={16} />,
};

export function App() {
  return window.location.pathname === "/openai_eco" ? (
    <Suspense fallback={<main className="app-shell">Loading OpenAI ecosystem...</main>}>
      <OpenAiEcoPage />
    </Suspense>
  ) : (
    <DashboardPage />
  );
}

function DashboardPage() {
  const [dashboard, setDashboard] = useState<DashboardResponse>(() => demoDashboard());
  const [loading, setLoading] = useState(true);
  const [lastRefresh, setLastRefresh] = useState<Date | null>(null);

  async function loadDashboard() {
    setLoading(true);
    try {
      const response = await fetch("/api/dashboard");
      if (!response.ok) throw new Error(`API returned ${response.status}`);
      const data = (await response.json()) as DashboardResponse;
      setDashboard(data);
    } catch {
      setDashboard(demoDashboard());
    } finally {
      setLoading(false);
      setLastRefresh(new Date());
    }
  }

  useEffect(() => {
    void loadDashboard();
  }, []);

  const riskScore = useMemo(() => {
    const weights: Record<Status, number> = { good: 10, neutral: 35, warning: 65, risk: 90 };
    const total = dashboard.metrics.reduce((sum, metric) => sum + weights[metric.status], 0);
    return Math.round(total / dashboard.metrics.length);
  }, [dashboard.metrics]);
  const localizedSectors = useMemo(
    () =>
      dashboard.sectors.map((sector) => ({
        ...sector,
        sector: localizeSector(sector.sector),
      })),
    [dashboard.sectors],
  );

  return (
    <main className="app-shell">
      <header className="topbar">
        <div>
          <p className="eyebrow">AS Risk Trace / 风险追踪</p>
          <h1>美股市场风险仪表盘 / U.S. Market Risk Dashboard</h1>
        </div>
        <div className="topbar-actions">
          <div className={`mode-pill ${dashboard.mode}`}>
            <Database size={15} />
            {dashboard.mode === "live" ? "真实数据 / Live data" : "演示数据 / Demo data"}
          </div>
          <a className="mode-pill nav-pill" href="/openai_eco">
            OpenAI 生态
          </a>
          <button className="icon-button" type="button" onClick={loadDashboard} aria-label="Refresh dashboard">
            <RefreshCw size={17} className={loading ? "spin" : ""} />
          </button>
        </div>
      </header>

      <section className="summary-band">
        <div className="risk-meter">
          <div className="meter-copy">
            <p className="eyebrow">综合风险 / Composite Risk</p>
            <strong>{riskScore}</strong>
            <span>/ 100</span>
          </div>
          <div className="meter-track" aria-hidden="true">
            <div style={{ width: `${riskScore}%` }} />
          </div>
        </div>
        <div className="summary-meta">
          <span>
            <CalendarClock size={16} />
            截至 / As of {dashboard.asOf}
          </span>
          <span>
            <Activity size={16} />
            刷新 / Refreshed {lastRefresh ? lastRefresh.toLocaleTimeString() : "加载中 / loading"}
          </span>
        </div>
      </section>

      <section className="metric-grid" aria-label="Market risk metrics">
        {dashboard.metrics.map((metric) => (
          <MetricCardView metric={localizeMetric(metric)} key={metric.key} />
        ))}
      </section>

      <section className="official-band">
        <PanelTitle icon={<FileSearch size={18} />} title="免费官方源监控 / Free Official Source Monitor" />
        <div className="official-grid">
          {dashboard.officialSignals.map((signal) => (
            <OfficialSignalCard signal={localizeOfficialSignal(signal)} key={signal.key} />
          ))}
        </div>
      </section>

      <section className="workspace-grid">
        <div className="panel wide">
          <PanelTitle icon={<BarChart3 size={18} />} title="信号历史 / Signal History" />
          <div className="chart-grid">
            {dashboard.series.map((series) => (
              <LinePanel series={localizeSeries(series)} key={series.key} />
            ))}
          </div>
        </div>

        <div className="panel">
          <PanelTitle icon={<ArrowDownRight size={18} />} title="行业趋势宽度 / Sector Trend Breadth" compact />
          <div className="bar-chart">
            <ResponsiveContainer width="100%" height={310}>
              <BarChart data={localizedSectors} layout="vertical" margin={{ top: 6, right: 18, bottom: 4, left: 12 }}>
                <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                <XAxis type="number" domain={[0, 100]} tickFormatter={(value) => `${value}%`} />
                <YAxis dataKey="sector" type="category" width={138} tick={{ fontSize: 11 }} />
                <Tooltip formatter={(value) => [`${Number(value).toFixed(1)}%`, "上升趋势 / Uptrend"]} />
                <Bar dataKey="uptrendPercent" radius={[0, 5, 5, 0]} fill="#277f7a" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="panel">
          <PanelTitle icon={<ShieldAlert size={18} />} title="当前警报 / Active Alerts" />
          <div className="alert-list">
            {dashboard.alerts.map((alert) => (
              <article className={`alert-item ${alert.severity}`} key={alert.id}>
                <span>{localizeSeverity(alert.severity)}</span>
                <h3>{localizeAlert(alert.id, alert.title)}</h3>
                <p>{localizeAlertMessage(alert.id, alert.message)}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="sources-band">
        <PanelTitle icon={<Database size={18} />} title="数据来源 / Data Sources" />
        <div className="source-grid">
          {dashboard.sources.map((source) => (
            <a href={source.url} target="_blank" rel="noreferrer" className="source-link" key={source.name}>
              <strong>{localizeSourceName(source.name)}</strong>
              <span>{localizeCadence(source.cadence)}</span>
              <p>{localizeSourceNote(source.name, source.note)}</p>
            </a>
          ))}
        </div>
      </section>
    </main>
  );
}

function OfficialSignalCard({ signal }: { signal: OfficialSignal }) {
  return (
    <a className={`official-card ${signal.status}`} href={signal.url} target="_blank" rel="noreferrer">
      <div className="official-head">
        <span>{signal.source}</span>
        <span>{signal.cadence}</span>
      </div>
      <h3>{signal.title}</h3>
      <strong>{signal.displayValue}</strong>
      <p>{signal.summary}</p>
      <footer>截至 / As of {signal.asOf}</footer>
    </a>
  );
}

function MetricCardView({ metric }: { metric: MetricCard }) {
  return (
    <article className={`metric-card ${metric.status}`}>
      <div className="metric-head">
        <span className="status-icon">{statusIcons[metric.status]}</span>
        <span>{statusLabels[metric.status]}</span>
      </div>
      <h2>{metric.label}</h2>
      <div className="metric-value">{metric.displayValue}</div>
      <p>{metric.summary}</p>
      <footer>{metric.source}</footer>
    </article>
  );
}

function PanelTitle({ icon, title, compact = false }: { icon: JSX.Element; title: string; compact?: boolean }) {
  return (
    <div className={`panel-title${compact ? " compact" : ""}`}>
      {icon}
      <h2>{title}</h2>
    </div>
  );
}

function LinePanel({ series }: { series: ChartSeries }) {
  return (
    <div className="line-panel">
      <h3>{series.label}</h3>
      <ResponsiveContainer width="100%" height={185}>
        <LineChart data={series.points} margin={{ top: 8, right: 14, bottom: 0, left: 0 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="date" minTickGap={22} tick={{ fontSize: 11 }} />
          <YAxis tick={{ fontSize: 11 }} width={38} />
          <Tooltip formatter={(value) => [formatChartValue(Number(value), series.unit), series.label]} />
          <Line type="monotone" dataKey="value" stroke="#225d9a" strokeWidth={2.5} dot={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

function formatChartValue(value: number, unit?: string) {
  if (unit === "%") return `${value.toFixed(1)}%`;
  return value.toFixed(2);
}

const metricCopy: Record<string, Partial<MetricCard>> = {
  "market-breadth-8d": {
    label: "8日市场宽度 / 8D Market Breadth",
    summary: "追踪有多少成分股站上 8 日均线；指数上涨但宽度下降时，说明行情由少数权重股支撑。",
    source: "成分股 OHLCV 计算 / Computed from constituent OHLCV",
  },
  "uptrend-share": {
    label: "上升趋势占比 / Uptrend Share",
    summary: "统计处于 50/200 日均线多头排列的股票比例，用来观察上涨是否具有广泛参与度。",
    source: "50/200日均线计算 / 50/200 day moving averages",
  },
  "distribution-days": {
    label: "派发日计数 / Distribution Days",
    summary: "下跌且放量的交易日代表潜在机构派发；滚动窗口达到 5 天以上时风险升高。",
    source: "SPY/QQQ 量价数据 / SPY and QQQ OHLCV",
  },
  "xly-xlp-cross": {
    label: "XLY/XLP 风险机制 / XLY/XLP Regime",
    summary: "比较可选消费与必需消费 ETF；比值走弱通常代表资金转向防御资产。",
    source: "XLY 与 XLP 收盘价 / XLY and XLP close prices",
  },
  "ai-dispersion": {
    label: "AI 主题分化度 / AI Theme Dispersion",
    summary: "观察 AI/半导体股票池收益离散度；分化上升代表主题交易开始瓦解。",
    source: "AI 观察池收益 / AI watchlist returns",
  },
  "margin-debt-yoy": {
    label: "FINRA 杠杆同比 / FINRA Margin Debt YoY",
    summary: "客户保证金债务同比增速，用来衡量市场杠杆和投机情绪是否过热。",
    source: "FINRA 保证金统计 / FINRA Margin Statistics",
  },
  "cboe-put-call": {
    label: "CBOE 看跌/看涨比 / CBOE Put/Call",
    summary: "Put/Call 比率偏低代表市场更偏乐观，极低时可能反映缺乏回调防备。",
    source: "CBOE 期权市场统计 / CBOE Options Statistics",
  },
};

const seriesLabels: Record<string, string> = {
  "market-breadth-8d": "8日市场宽度 / 8D Market Breadth",
  "distribution-days": "派发日计数 / Distribution Days",
  "xly-xlp-ratio": "XLY/XLP 比值 / XLY/XLP Ratio",
  "ai-dispersion": "AI 观察池分化度 / AI Watchlist Dispersion",
};

const alertCopy: Record<string, { title: string; message: string }> = {
  "market-breadth-8d": {
    title: "市场宽度偏弱 / Market breadth is soft",
    message: "站上短期均线的股票比例偏低，指数上涨的参与度不足。",
  },
  "uptrend-share": {
    title: "上升趋势占比偏低 / Uptrend share is weak",
    message: "处于中长期多头排列的股票不足，市场内部结构仍需修复。",
  },
  "distribution-days": {
    title: "派发压力升高 / Distribution pressure is elevated",
    message: "滚动派发日达到风险区间。指数创新高需要成交量和市场宽度共同确认。",
  },
  "xly-xlp-cross": {
    title: "防御性轮动启动 / Defensive rotation is active",
    message: "XLY/XLP 比值走弱，说明资金偏好正在从成长和风险资产转向防御资产。",
  },
  "live-ingestion-pending": {
    title: "真实数据正在预热 / Live ingestion is warming up",
    message: "D1 中还没有足够的真实指标。等待定时任务或手动触发几次入库后会逐步替换演示数据。",
  },
  "data-stale": {
    title: "真实数据落后 / Live data is stale",
    message: "最新计算日期落后于最近一个美股交易日，通常是行情源日线延迟或分批入库尚未完成。",
  },
};

const sourceCopy: Record<string, { name: string; note: string }> = {
  "FINRA Margin Statistics": {
    name: "FINRA 保证金统计 / FINRA Margin Statistics",
    note: "官方月度保证金债务和客户余额表。",
  },
  "CBOE Market Statistics": {
    name: "CBOE 市场统计 / CBOE Market Statistics",
    note: "Put/Call 比率和美国期权市场成交统计。",
  },
  "Polygon.io or Alpha Vantage": {
    name: "Polygon.io 或 Alpha Vantage / Market Data API",
    note: "用于计算市场宽度、趋势、派发日和 ETF 比值的 OHLCV 数据。",
  },
};

const officialCopy: Record<string, Partial<OfficialSignal>> = {
  "official-finra-margin-debt": {
    title: "FINRA 保证金债务 / FINRA Margin Debt",
    summary: "客户证券保证金账户借款余额，官方月度发布；快速上升通常代表市场杠杆和投机热度升高。",
    source: "FINRA 官方统计 / FINRA Statistics",
    cadence: "月度 / Monthly",
  },
  "official-cboe-put-call": {
    title: "CBOE 股权 Put/Call / CBOE Equity Put/Call",
    summary: "股权期权看跌/看涨成交量比率；偏低代表市场更乐观，极低时可能提示情绪过热。",
    source: "CBOE 官方统计 / Cboe Statistics",
    cadence: "每日 / Daily",
  },
  "official-fred-stress": {
    title: "FRED 金融压力 / FRED Financial Stress",
    summary: "圣路易斯联储金融压力序列，用来观察信用、利率和风险资产压力是否同步升高。",
    source: "FRED 官方 API / FRED API",
    cadence: "每周 / Weekly",
  },
  "official-sec-filings": {
    title: "SEC 披露脉冲 / SEC Filing Pulse",
    summary: "追踪 AI 基础设施观察池近期 8-K、10-Q、10-K 披露，用于捕捉公司事件风险。",
    source: "SEC EDGAR 官方 API / SEC EDGAR",
    cadence: "盘中 / Intraday",
  },
  "official-treasury-cash": {
    title: "美国财政部现金 / Treasury Cash Balance",
    summary: "Daily Treasury Statement 中的 TGA 收盘余额；可作为流动性和财政现金管理的旁路观察项。",
    source: "财政部 Fiscal Data / Treasury Fiscal Data",
    cadence: "每日 / Daily",
  },
};

const sectorCopy: Record<string, string> = {
  "Information Technology": "信息技术 / Information Technology",
  Energy: "能源 / Energy",
  "Real Estate": "房地产 / Real Estate",
  "Communication Services": "通信服务 / Communication Services",
  "Consumer Discretionary": "可选消费 / Consumer Discretionary",
  Financials: "金融 / Financials",
  Industrials: "工业 / Industrials",
  "Health Care": "医疗保健 / Health Care",
  "Consumer Staples": "必需消费 / Consumer Staples",
  Materials: "材料 / Materials",
  Utilities: "公用事业 / Utilities",
};

function localizeMetric(metric: MetricCard): MetricCard {
  return { ...metric, ...metricCopy[metric.key] };
}

function localizeSeries(series: ChartSeries): ChartSeries {
  return { ...series, label: seriesLabels[series.key] ?? series.label };
}

function localizeOfficialSignal(signal: OfficialSignal): OfficialSignal {
  return { ...signal, ...officialCopy[signal.key] };
}

function localizeAlert(id: string, fallback: string) {
  return alertCopy[alertKey(id)]?.title ?? fallback;
}

function localizeAlertMessage(id: string, fallback: string) {
  return alertCopy[alertKey(id)]?.message ?? fallback;
}

function localizeSourceName(name: string) {
  return sourceCopy[name]?.name ?? name;
}

function localizeSourceNote(name: string, fallback: string) {
  return sourceCopy[name]?.note ?? fallback;
}

function localizeCadence(cadence: string) {
  if (cadence === "Monthly") return "月度 / Monthly";
  if (cadence === "Daily / intraday") return "每日/盘中 / Daily / intraday";
  if (cadence === "Daily") return "每日 / Daily";
  return cadence;
}

function localizeSector(sector: string) {
  return sectorCopy[sector] ?? sector;
}

function localizeSeverity(severity: string) {
  if (severity === "risk") return "风险 / Risk";
  if (severity === "warning") return "警告 / Warning";
  return "信息 / Info";
}

function alertKey(id: string) {
  return Object.keys(alertCopy).find((key) => id === key || id.startsWith(`${key}-`)) ?? id;
}
