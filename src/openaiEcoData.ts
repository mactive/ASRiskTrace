export type EcoNodeKind = "anchor" | "cloud" | "chip" | "data-center" | "media" | "finance";

export type EcoRelationship =
  | "customer"
  | "revenueShare"
  | "investor"
  | "repurchase"
  | "financing";

export type EcoNode = {
  id: string;
  label: string;
  ticker?: string;
  kind: EcoNodeKind;
  summary: string;
  exposure: string;
  x: number;
  y: number;
};

export type EcoFlow = {
  id: string;
  source: string;
  target: string;
  relationship: EcoRelationship;
  label: string;
  amountBn?: number;
  status?: "announced" | "reported" | "tbd";
  year?: string;
  note: string;
  sourceNote: string;
};

export type RelationshipMeta = {
  key: EcoRelationship;
  label: string;
  shortLabel: string;
  color: string;
  dash: string;
  description: string;
};

export const relationshipMeta: RelationshipMeta[] = [
  {
    key: "customer",
    label: "客户/采购",
    shortLabel: "Customer",
    color: "#245f59",
    dash: "0",
    description: "算力、芯片、云服务或内容授权的采购需求。",
  },
  {
    key: "revenueShare",
    label: "收入分成",
    shortLabel: "Revenue share",
    color: "#1d6f97",
    dash: "8 5",
    description: "合作或转售协议下的收入分享安排。",
  },
  {
    key: "investor",
    label: "投资/权益",
    shortLabel: "Investor",
    color: "#8b2f4d",
    dash: "3 3",
    description: "股权、可转债、战略投资或经济权益安排。",
  },
  {
    key: "repurchase",
    label: "回购/承诺",
    shortLabel: "Repurchase",
    color: "#7a4b12",
    dash: "10 5 2 5",
    description: "与采购、容量或回购相关的长期承诺。",
  },
  {
    key: "financing",
    label: "厂商融资/优惠条款",
    shortLabel: "Vendor financing",
    color: "#5a62c8",
    dash: "1 0",
    description: "优惠融资、供应商条款或支持数据中心扩张的资本。",
  },
];

export const ecoNodes: EcoNode[] = [
  {
    id: "openai",
    label: "OpenAI",
    kind: "anchor",
    summary: "模型与应用层核心，向云、芯片和数据中心侧购买大规模算力。",
    exposure: "资本流入依赖战略投资；资本流出集中在算力采购、云服务与长期容量承诺。",
    x: 600,
    y: 130,
  },
  {
    id: "microsoft",
    label: "Microsoft",
    ticker: "MSFT",
    kind: "cloud",
    summary: "OpenAI 的战略投资者与 Azure 云服务伙伴。",
    exposure: "投资、云服务采购和收入分成同时存在，既是资金来源也是基础设施供应方。",
    x: 600,
    y: 335,
  },
  {
    id: "oracle",
    label: "Oracle",
    ticker: "ORCL",
    kind: "cloud",
    summary: "大型云和数据中心容量供应方。",
    exposure: "图中体现为 OpenAI 与 Oracle 的长期算力/云支出承诺。",
    x: 345,
    y: 335,
  },
  {
    id: "amazon",
    label: "Amazon",
    ticker: "AMZN",
    kind: "cloud",
    summary: "AWS 相关算力、融资或数据中心合作方。",
    exposure: "与数据中心租赁和优惠融资条款相关，形成云资本开支链条。",
    x: 1050,
    y: 335,
  },
  {
    id: "nvidia",
    label: "Nvidia",
    ticker: "NVDA",
    kind: "chip",
    summary: "AI 加速器供应商，连接 OpenAI、云厂商和 CoreWeave。",
    exposure: "既通过 GPU 销售获益，也通过投资和供应链融资扩大需求弹性。",
    x: 480,
    y: 530,
  },
  {
    id: "amd",
    label: "AMD",
    ticker: "AMD",
    kind: "chip",
    summary: "OpenAI 相关芯片采购和潜在认股权安排参与方。",
    exposure: "以 AI 加速器订单和相关商业协议为主要敞口。",
    x: 165,
    y: 530,
  },
  {
    id: "coreweave",
    label: "CoreWeave",
    ticker: "CRWV",
    kind: "data-center",
    summary: "GPU 云和数据中心容量供应商。",
    exposure: "承接 OpenAI/Microsoft/Nvidia 链条中的算力采购、融资和租赁安排。",
    x: 805,
    y: 335,
  },
  {
    id: "lease",
    label: "Data Center Lease",
    kind: "finance",
    summary: "数据中心租赁与长期容量承诺的汇总节点。",
    exposure: "展示云厂商和 GPU 云公司背后的租赁负债、资本承诺与融资结构。",
    x: 815,
    y: 530,
  },
  {
    id: "disney",
    label: "Disney",
    ticker: "DIS",
    kind: "media",
    summary: "内容与分发侧合作方。",
    exposure: "图中体现为潜在收入分成或合作条款，金额仍待确认。",
    x: 165,
    y: 250,
  },
];

export const ecoFlows: EcoFlow[] = [
  {
    id: "msft-openai-investment",
    source: "microsoft",
    target: "openai",
    relationship: "investor",
    label: "$13 bn",
    amountBn: 13,
    year: "2023",
    status: "reported",
    note: "Microsoft 对 OpenAI 的战略投资规模。",
    sourceNote: "Morgan Stanley exhibit, company reports and press coverage.",
  },
  {
    id: "openai-msft-cloud",
    source: "openai",
    target: "microsoft",
    relationship: "customer",
    label: "$250 bn",
    amountBn: 250,
    status: "reported",
    note: "OpenAI 对 Microsoft/Azure 相关算力或云支出承诺的图示金额。",
    sourceNote: "Morgan Stanley exhibit.",
  },
  {
    id: "msft-openai-revenue",
    source: "microsoft",
    target: "openai",
    relationship: "revenueShare",
    label: "$6.1 bn",
    amountBn: 6.1,
    status: "reported",
    note: "Microsoft 与 OpenAI 之间的收入分享关系。",
    sourceNote: "Morgan Stanley exhibit.",
  },
  {
    id: "openai-oracle-cloud",
    source: "openai",
    target: "oracle",
    relationship: "customer",
    label: "$300 bn",
    amountBn: 300,
    status: "reported",
    note: "OpenAI 对 Oracle 相关云/算力容量的长期采购承诺。",
    sourceNote: "Morgan Stanley exhibit.",
  },
  {
    id: "openai-amd-chips",
    source: "openai",
    target: "amd",
    relationship: "customer",
    label: "$100 bn",
    amountBn: 100,
    status: "reported",
    note: "OpenAI 与 AMD 的芯片采购和相关商业安排。",
    sourceNote: "Morgan Stanley exhibit.",
  },
  {
    id: "openai-amd-revenue",
    source: "openai",
    target: "amd",
    relationship: "revenueShare",
    label: "$TBD",
    status: "tbd",
    note: "OpenAI/AMD 相关条款中的潜在权益或分成尚未量化。",
    sourceNote: "Morgan Stanley exhibit.",
  },
  {
    id: "openai-nvidia-investment",
    source: "nvidia",
    target: "openai",
    relationship: "investor",
    label: "$100 bn",
    amountBn: 100,
    status: "announced",
    note: "Nvidia 对 OpenAI 的投资或部署支持承诺。",
    sourceNote: "Morgan Stanley exhibit and public reporting.",
  },
  {
    id: "nvidia-openai-repurchase",
    source: "openai",
    target: "nvidia",
    relationship: "repurchase",
    label: "$30 bn",
    amountBn: 30,
    status: "reported",
    note: "图中标注的 OpenAI 与 Nvidia 相关回购/承诺安排。",
    sourceNote: "Morgan Stanley exhibit.",
  },
  {
    id: "openai-coreweave",
    source: "openai",
    target: "coreweave",
    relationship: "customer",
    label: "$22.4 bn",
    amountBn: 22.4,
    status: "reported",
    note: "OpenAI 从 CoreWeave 采购 GPU 云容量。",
    sourceNote: "Morgan Stanley exhibit.",
  },
  {
    id: "openai-coreweave-revenue",
    source: "openai",
    target: "coreweave",
    relationship: "revenueShare",
    label: "$0.35 bn",
    amountBn: 0.35,
    status: "reported",
    note: "OpenAI/CoreWeave 相关收入分享或权益条款。",
    sourceNote: "Morgan Stanley exhibit.",
  },
  {
    id: "openai-amazon-financing",
    source: "amazon",
    target: "openai",
    relationship: "financing",
    label: "$50 bn",
    amountBn: 50,
    status: "reported",
    note: "Amazon 与 OpenAI 生态相关的融资或优惠条款。",
    sourceNote: "Morgan Stanley exhibit.",
  },
  {
    id: "openai-amazon-customer",
    source: "openai",
    target: "amazon",
    relationship: "customer",
    label: "$138 bn",
    amountBn: 138,
    status: "reported",
    note: "OpenAI/Amazon 相关云或容量采购图示金额。",
    sourceNote: "Morgan Stanley exhibit.",
  },
  {
    id: "amazon-lease-financing",
    source: "amazon",
    target: "lease",
    relationship: "financing",
    label: "$96.4 bn",
    amountBn: 96.4,
    status: "reported",
    note: "Amazon 相关数据中心租赁或融资支持。",
    sourceNote: "Morgan Stanley exhibit.",
  },
  {
    id: "nvidia-lease-investment",
    source: "nvidia",
    target: "lease",
    relationship: "investor",
    label: "$22.7 bn",
    amountBn: 22.7,
    status: "reported",
    note: "Nvidia 链条对应的数据中心租赁或融资流。",
    sourceNote: "Morgan Stanley exhibit.",
  },
  {
    id: "coreweave-lease-customer",
    source: "coreweave",
    target: "lease",
    relationship: "customer",
    label: "$38.5 bn",
    amountBn: 38.5,
    status: "reported",
    note: "CoreWeave 的数据中心租赁承诺。",
    sourceNote: "Morgan Stanley exhibit.",
  },
  {
    id: "lease-coreweave-financing",
    source: "lease",
    target: "coreweave",
    relationship: "financing",
    label: "$21 bn",
    amountBn: 21,
    status: "reported",
    note: "租赁/融资结构对 CoreWeave 扩张的支持。",
    sourceNote: "Morgan Stanley exhibit.",
  },
  {
    id: "msft-coreweave-customer",
    source: "microsoft",
    target: "coreweave",
    relationship: "customer",
    label: "$10 bn",
    amountBn: 10,
    status: "reported",
    note: "Microsoft 向 CoreWeave 采购 GPU 云或容量。",
    sourceNote: "Morgan Stanley exhibit.",
  },
  {
    id: "msft-lease-customer",
    source: "microsoft",
    target: "lease",
    relationship: "customer",
    label: "$145.1 bn",
    amountBn: 145.1,
    status: "reported",
    note: "Microsoft 相关数据中心租赁或容量承诺。",
    sourceNote: "Morgan Stanley exhibit.",
  },
  {
    id: "nvidia-coreweave-investment",
    source: "nvidia",
    target: "coreweave",
    relationship: "investor",
    label: "$1.3 bn",
    amountBn: 1.3,
    status: "reported",
    note: "Nvidia 对 CoreWeave 的投资或权益敞口。",
    sourceNote: "Morgan Stanley exhibit.",
  },
  {
    id: "nvidia-coreweave-repurchase",
    source: "nvidia",
    target: "coreweave",
    relationship: "repurchase",
    label: "$4 bn",
    amountBn: 4,
    status: "reported",
    note: "Nvidia/CoreWeave 相关回购或采购承诺。",
    sourceNote: "Morgan Stanley exhibit.",
  },
  {
    id: "nvidia-coreweave-customer",
    source: "nvidia",
    target: "coreweave",
    relationship: "customer",
    label: "$6.3 bn",
    amountBn: 6.3,
    status: "reported",
    note: "Nvidia 与 CoreWeave 之间的采购或服务关系。",
    sourceNote: "Morgan Stanley exhibit.",
  },
  {
    id: "oracle-nvidia-repurchase",
    source: "oracle",
    target: "nvidia",
    relationship: "repurchase",
    label: "$261 bn",
    amountBn: 261,
    status: "reported",
    note: "Oracle 与 Nvidia 供应链/采购承诺。",
    sourceNote: "Morgan Stanley exhibit.",
  },
  {
    id: "oracle-amd-repurchase",
    source: "oracle",
    target: "amd",
    relationship: "repurchase",
    label: "$5.7 bn",
    amountBn: 5.7,
    status: "reported",
    note: "Oracle 与 AMD 相关采购承诺。",
    sourceNote: "Morgan Stanley exhibit.",
  },
  {
    id: "oracle-nvidia-investor",
    source: "oracle",
    target: "nvidia",
    relationship: "investor",
    label: "$TBD",
    status: "tbd",
    note: "Oracle/Nvidia 生态中尚待量化的资本或权益关系。",
    sourceNote: "Morgan Stanley exhibit.",
  },
  {
    id: "openai-disney-revenue",
    source: "disney",
    target: "openai",
    relationship: "revenueShare",
    label: "$1 bn",
    amountBn: 1,
    status: "reported",
    note: "Disney 与 OpenAI 相关内容或收入分享安排。",
    sourceNote: "Morgan Stanley exhibit.",
  },
  {
    id: "disney-amd-customer",
    source: "disney",
    target: "amd",
    relationship: "customer",
    label: "$TBD",
    status: "tbd",
    note: "Disney 与 AMD 相关采购或合作关系尚未量化。",
    sourceNote: "Morgan Stanley exhibit.",
  },
];

export const sourceLinks = [
  {
    label: "Morgan Stanley Research exhibit",
    url: "user supplied image",
    note: "本页结构化数据主要来自用户提供的 Exhibit 1: OpenAI Ecosystem Capital Flows。",
  },
  {
    label: "Financial Times reference",
    url: "https://www.ft.com/content/c26d916c-ca1a-4fbe-9b17-6f94d14f222a",
    note: "FT 原文受访问限制，本页保留为参考链接并在 UI 中提示需核对原文。",
  },
];
