export type Status = "good" | "neutral" | "warning" | "risk";

export type MetricCard = {
  key: string;
  label: string;
  value: number;
  displayValue: string;
  unit?: string;
  status: Status;
  summary: string;
  source: string;
  asOf: string;
};

export type SeriesPoint = {
  date: string;
  value: number;
  secondary?: number;
};

export type ChartSeries = {
  key: string;
  label: string;
  unit?: string;
  points: SeriesPoint[];
};

export type SectorTrend = {
  sector: string;
  uptrendPercent: number;
  status: Status;
};

export type DashboardAlert = {
  id: string;
  severity: "info" | "warning" | "risk";
  title: string;
  message: string;
  asOf: string;
};

export type DashboardSource = {
  name: string;
  url: string;
  cadence: string;
  note: string;
};

export type OfficialSignal = {
  key: string;
  title: string;
  displayValue: string;
  status: Status;
  summary: string;
  source: string;
  asOf: string;
  cadence: string;
  url: string;
};

export type DashboardResponse = {
  asOf: string;
  generatedAt: string;
  mode: "demo" | "live";
  metrics: MetricCard[];
  series: ChartSeries[];
  sectors: SectorTrend[];
  alerts: DashboardAlert[];
  sources: DashboardSource[];
  officialSignals: OfficialSignal[];
};
