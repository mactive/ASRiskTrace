import { useEffect, useMemo, useRef, useState } from "react";
import * as d3 from "d3";
import {
  ArrowLeft,
  Building2,
  CircleDollarSign,
  Filter,
  Grip,
  Layers3,
  Network,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  Search,
  Table2,
} from "lucide-react";
import {
  ecoFlows,
  ecoNodes,
  relationshipMeta,
  sourceLinks,
  type EcoFlow,
  type EcoNode,
  type EcoRelationship,
} from "./openaiEcoData";

type LayoutMode = "ecosystem" | "capital" | "supply" | "counterparty";
type SortKey = "amount" | "source" | "target" | "relationship";

type GraphNode = EcoNode &
  d3.SimulationNodeDatum & {
    radius: number;
  };

type GraphLink = EcoFlow & d3.SimulationLinkDatum<GraphNode>;
type RoutedGraphLink = GraphLink & {
  curveOffset: number;
  labelShift: number;
};

const GRAPH_SIZE = 900;
const SOURCE_WIDTH = 1220;
const SOURCE_HEIGHT = 650;

const nodeKindLabels: Record<EcoNode["kind"], string> = {
  anchor: "模型/应用",
  cloud: "云/平台",
  chip: "芯片",
  "data-center": "数据中心",
  media: "内容",
  finance: "融资/租赁",
};

const relationshipByKey = new Map(relationshipMeta.map((item) => [item.key, item]));

export function OpenAiEcoPage() {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [layoutMode, setLayoutMode] = useState<LayoutMode>("ecosystem");
  const [selectedNode, setSelectedNode] = useState("openai");
  const [selectedFlow, setSelectedFlow] = useState<string | null>(null);
  const [sortKey, setSortKey] = useState<SortKey>("amount");
  const [query, setQuery] = useState("");
  const [controlsCollapsed, setControlsCollapsed] = useState(false);
  const [activeRelationships, setActiveRelationships] = useState<Record<EcoRelationship, boolean>>(() =>
    relationshipMeta.reduce(
      (acc, item) => ({
        ...acc,
        [item.key]: true,
      }),
      {} as Record<EcoRelationship, boolean>,
    ),
  );

  const visibleFlows = useMemo(
    () => ecoFlows.filter((flow) => activeRelationships[flow.relationship]),
    [activeRelationships],
  );

  const nodeStats = useMemo(() => {
    const initial = new Map(
      ecoNodes.map((node) => [
        node.id,
        {
          inflow: 0,
          outflow: 0,
          knownLinks: 0,
          tbdLinks: 0,
          totalLinks: 0,
        },
      ]),
    );

    ecoFlows.forEach((flow) => {
      const source = initial.get(flow.source);
      const target = initial.get(flow.target);
      if (source) {
        source.outflow += flow.amountBn ?? 0;
        source.totalLinks += 1;
        source.knownLinks += flow.amountBn ? 1 : 0;
        source.tbdLinks += flow.amountBn ? 0 : 1;
      }
      if (target) {
        target.inflow += flow.amountBn ?? 0;
        target.totalLinks += 1;
        target.knownLinks += flow.amountBn ? 1 : 0;
        target.tbdLinks += flow.amountBn ? 0 : 1;
      }
    });

    return initial;
  }, []);

  const selectedNodeData = ecoNodes.find((node) => node.id === selectedNode) ?? ecoNodes[0];
  const selectedNodeStats = nodeStats.get(selectedNodeData.id);
  const selectedFlowData = selectedFlow ? ecoFlows.find((flow) => flow.id === selectedFlow) : null;

  const totalKnownAmount = useMemo(
    () => visibleFlows.reduce((sum, flow) => sum + (flow.amountBn ?? 0), 0),
    [visibleFlows],
  );
  const tbdCount = useMemo(() => visibleFlows.filter((flow) => !flow.amountBn).length, [visibleFlows]);

  const tableFlows = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    const nodeLabel = (id: string) => ecoNodes.find((node) => node.id === id)?.label ?? id;
    const filtered = visibleFlows.filter((flow) => {
      if (!normalizedQuery) return true;
      return [nodeLabel(flow.source), nodeLabel(flow.target), flow.label, flow.note, relationshipByKey.get(flow.relationship)?.label]
        .join(" ")
        .toLowerCase()
        .includes(normalizedQuery);
    });

    return [...filtered].sort((a, b) => {
      if (sortKey === "amount") return (b.amountBn ?? -1) - (a.amountBn ?? -1);
      if (sortKey === "source") return nodeLabel(a.source).localeCompare(nodeLabel(b.source));
      if (sortKey === "target") return nodeLabel(a.target).localeCompare(nodeLabel(b.target));
      return relationshipByKey.get(a.relationship)!.label.localeCompare(relationshipByKey.get(b.relationship)!.label);
    });
  }, [query, sortKey, visibleFlows]);

  useEffect(() => {
    if (!svgRef.current) return;

    const svg = d3.select(svgRef.current);
    svg.selectAll("*").remove();

    const activeRelationshipKeys = new Set(visibleFlows.map((flow) => flow.relationship));
    const nodes: GraphNode[] = ecoNodes.map((node) => ({
      ...node,
      x: layoutTarget(node, layoutMode).x,
      y: layoutTarget(node, layoutMode).y,
      radius: node.id === "openai" ? 40 : 31,
    }));
    const links: RoutedGraphLink[] = routeLinks(visibleFlows);

    const defs = svg.append("defs");
    relationshipMeta.forEach((meta) => {
      defs
        .append("marker")
        .attr("id", `arrow-${meta.key}`)
        .attr("viewBox", "0 -5 10 10")
        .attr("refX", 18)
        .attr("refY", 0)
        .attr("markerWidth", 5.5)
        .attr("markerHeight", 5.5)
        .attr("orient", "auto")
        .append("path")
        .attr("d", "M0,-5L10,0L0,5")
        .attr("fill", meta.color);
    });

    const zoomLayer = svg.append("g").attr("class", "eco-graph-zoom");
    svg.call(
      d3
        .zoom<SVGSVGElement, unknown>()
        .scaleExtent([0.62, 2.2])
        .on("zoom", (event) => {
          zoomLayer.attr("transform", event.transform);
        }),
    );

    const linksLayer = zoomLayer.append("g").attr("class", "eco-links");
    const labelsLayer = zoomLayer.append("g").attr("class", "eco-edge-labels");
    const nodesLayer = zoomLayer.append("g").attr("class", "eco-nodes");

    const link = linksLayer
      .selectAll<SVGPathElement, RoutedGraphLink>("path")
      .data(links)
      .join("path")
      .attr("class", "eco-link")
      .attr("stroke", (flow) => relationshipByKey.get(flow.relationship)!.color)
      .attr("stroke-dasharray", (flow) => relationshipByKey.get(flow.relationship)!.dash)
      .attr("stroke-width", (flow) => Math.max(1.8, Math.min(6, Math.sqrt(flow.amountBn ?? 3) / 3.2)))
      .attr("marker-end", (flow) => `url(#arrow-${flow.relationship})`)
      .on("click", (_event, flow) => {
        setSelectedFlow(flow.id);
        setSelectedNode(flowEndpointId(flow.target));
      });

    const edgeLabel = labelsLayer
      .selectAll<SVGTextElement, RoutedGraphLink>("text")
      .data(links.filter((flow) => flow.amountBn || flow.status === "tbd"))
      .join("text")
      .attr("class", "eco-edge-label")
      .text((flow) => flow.label)
      .on("click", (_event, flow) => {
        setSelectedFlow(flow.id);
        setSelectedNode(flowEndpointId(flow.target));
      });

    const node = nodesLayer
      .selectAll<SVGGElement, GraphNode>("g")
      .data(nodes)
      .join("g")
      .attr("class", (item) => `eco-node is-${item.kind}`)
      .classed("is-muted", (item) => {
        if (item.id === "openai") return false;
        return !links.some((flow) => flow.source === item.id || flow.target === item.id);
      })
      .on("click", (_event, item) => {
        setSelectedNode(item.id);
        setSelectedFlow(null);
      })
      .on("dblclick", (_event, item) => {
        item.fx = null;
        item.fy = null;
      })
      .call(
        d3
          .drag<SVGGElement, GraphNode>()
          .on("start", (event, item) => {
            if (!event.active) simulation.alphaTarget(0.18).restart();
            item.fx = item.x;
            item.fy = item.y;
          })
          .on("drag", (event, item) => {
            item.fx = event.x;
            item.fy = event.y;
          })
          .on("end", (event) => {
            if (!event.active) simulation.alphaTarget(0);
          }),
      );

    node.append("circle").attr("r", (item) => item.radius);
    node
      .append("text")
      .attr("class", "eco-node-label")
      .attr("text-anchor", "middle")
      .attr("dy", "-0.15em")
      .text((item) => item.label);
    node
      .append("text")
      .attr("class", "eco-node-sub")
      .attr("text-anchor", "middle")
      .attr("dy", "1.35em")
      .text((item) => item.ticker ?? nodeKindLabels[item.kind]);

    const simulation = d3
      .forceSimulation<GraphNode>(nodes)
      .force(
        "link",
        d3
          .forceLink<GraphNode, RoutedGraphLink>(links)
          .id((nodeDatum) => nodeDatum.id)
          .distance((flow) => {
          const amount = flow.amountBn ?? 18;
          const leaseSpacing = flow.source === "lease" || flow.target === "lease" ? 55 : 0;
          return 110 + leaseSpacing + Math.min(155, Math.sqrt(amount) * 9);
          })
          .strength(0.33),
      )
      .force("charge", d3.forceManyBody().strength(-600))
      .force("collide", d3.forceCollide<GraphNode>().radius((item) => item.radius + 18).iterations(2))
      .force("x", d3.forceX<GraphNode>((item) => layoutTarget(item, layoutMode).x).strength(0.1))
      .force("y", d3.forceY<GraphNode>((item) => layoutTarget(item, layoutMode).y).strength(0.1))
      .force("center", d3.forceCenter(GRAPH_SIZE / 2, GRAPH_SIZE / 2));

    simulation.on("tick", () => {
      link.attr("d", (flow) => curvedPath(flow));
      edgeLabel
        .attr("x", (flow) => labelPoint(flow).x)
        .attr("y", (flow) => labelPoint(flow).y)
        .attr("transform", (flow) => {
          const source = flow.source as GraphNode;
          const target = flow.target as GraphNode;
          const angle = (Math.atan2((target.y ?? 0) - (source.y ?? 0), (target.x ?? 0) - (source.x ?? 0)) * 180) / Math.PI;
          const normalizedAngle = angle > 90 || angle < -90 ? angle + 180 : angle;
          const point = labelPoint(flow);
          return `rotate(${normalizedAngle}, ${point.x}, ${point.y})`;
        });
      node.attr("transform", (item) => `translate(${item.x ?? 0},${item.y ?? 0})`);
    });

    if (activeRelationshipKeys.size === 0) {
      simulation.stop();
    }

    return () => {
      simulation.stop();
    };
  }, [layoutMode, visibleFlows]);

  function toggleRelationship(key: EcoRelationship) {
    setActiveRelationships((current) => ({
      ...current,
      [key]: !current[key],
    }));
  }

  function resetFilters() {
    setActiveRelationships(
      relationshipMeta.reduce(
        (acc, item) => ({
          ...acc,
          [item.key]: true,
        }),
        {} as Record<EcoRelationship, boolean>,
      ),
    );
    setQuery("");
    setSelectedNode("openai");
    setSelectedFlow(null);
  }

  return (
    <main className="eco-page">
      <header className="eco-topbar">
        <a className="eco-back" href="/" aria-label="Back to dashboard">
          <ArrowLeft size={17} />
        </a>
        <div>
          <p className="eyebrow">OpenAI 生态资本流 / Ecosystem Capital Flows</p>
          <h1>OpenAI 生态持股、采购与融资关系图谱</h1>
        </div>
        <div className="eco-top-actions">
          <a href="#eco-flow-table" className="eco-action">
            <Table2 size={16} />
            表格
          </a>
          <button className="eco-action" type="button" onClick={resetFilters}>
            <RefreshCw size={16} />
            重置
          </button>
        </div>
      </header>

      <section className="eco-kpi-grid" aria-label="OpenAI ecosystem summary">
        <MetricTile label="可量化资本/采购流" value={`$${formatBn(totalKnownAmount)} bn`} detail="筛选后已标注金额合计" />
        <MetricTile label="关系数量" value={String(visibleFlows.length)} detail={`${tbdCount} 条金额 TBD`} />
        <MetricTile label="参与节点" value={String(ecoNodes.length)} detail="云、芯片、数据中心、内容与融资" />
        <MetricTile label="核心风险" value="循环依赖" detail="投资、采购和收入分成互相放大" />
      </section>

      <section className={`eco-workspace ${controlsCollapsed ? "controls-collapsed" : ""}`}>
        <aside className="eco-control-panel" aria-label="Graph controls">
          <div className="eco-collapse-head">
            <PanelHeading icon={<Filter size={17} />} title="筛选维度" />
            <button
              className="eco-collapse-button"
              type="button"
              onClick={() => setControlsCollapsed((current) => !current)}
              aria-label={controlsCollapsed ? "展开筛选维度" : "折叠筛选维度"}
              title={controlsCollapsed ? "展开筛选维度" : "折叠筛选维度"}
            >
              {controlsCollapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
            </button>
          </div>

          {!controlsCollapsed && (
            <>
              <div className="eco-toggle-list">
                {relationshipMeta.map((item) => (
                  <label className="eco-check" key={item.key}>
                    <input
                      type="checkbox"
                      checked={activeRelationships[item.key]}
                      onChange={() => toggleRelationship(item.key)}
                    />
                    <span style={{ background: item.color }} />
                    <strong>{item.label}</strong>
                  </label>
                ))}
              </div>

              <PanelHeading icon={<Layers3 size={17} />} title="重排方式" />
              <div className="eco-segments">
                <button
                  type="button"
                  className={layoutMode === "ecosystem" ? "active" : ""}
                  onClick={() => setLayoutMode("ecosystem")}
                >
                  原图
                </button>
                <button type="button" className={layoutMode === "capital" ? "active" : ""} onClick={() => setLayoutMode("capital")}>
                  资本
                </button>
                <button type="button" className={layoutMode === "supply" ? "active" : ""} onClick={() => setLayoutMode("supply")}>
                  供应链
                </button>
                <button
                  type="button"
                  className={layoutMode === "counterparty" ? "active" : ""}
                  onClick={() => setLayoutMode("counterparty")}
                >
                  对手方
                </button>
              </div>

              <div className="eco-instruction">
                <Grip size={16} />
                <span>拖动节点可手动排版；双击节点释放固定位置；滚轮缩放图谱。</span>
              </div>

              <div className="eco-node-card">
                <span>{nodeKindLabels[selectedNodeData.kind]}</span>
                <h2>{selectedNodeData.label}</h2>
                <p>{selectedNodeData.summary}</p>
                <dl>
                  <div>
                    <dt>流入</dt>
                    <dd>${formatBn(selectedNodeStats?.inflow ?? 0)} bn</dd>
                  </div>
                  <div>
                    <dt>流出</dt>
                    <dd>${formatBn(selectedNodeStats?.outflow ?? 0)} bn</dd>
                  </div>
                  <div>
                    <dt>关系</dt>
                    <dd>{selectedNodeStats?.totalLinks ?? 0}</dd>
                  </div>
                </dl>
                <p>{selectedNodeData.exposure}</p>
              </div>
            </>
          )}
        </aside>

        <section className="eco-graph-panel" aria-label="OpenAI ecosystem graph">
          <div className="eco-graph-head">
            <PanelHeading icon={<Network size={18} />} title="可拖拽资本流图谱" />
            <div className="eco-legend" aria-label="Relationship legend">
              {relationshipMeta.map((item) => (
                <span key={item.key}>
                  <i style={{ background: item.color }} />
                  {item.shortLabel}
                </span>
              ))}
            </div>
          </div>
          <svg
            ref={svgRef}
            className="eco-graph"
            viewBox={`0 0 ${GRAPH_SIZE} ${GRAPH_SIZE}`}
            role="img"
            aria-label="OpenAI ecosystem capital flow graph"
          />
        </section>

        <aside className="eco-detail-panel" aria-label="Relationship details">
          <PanelHeading icon={<CircleDollarSign size={17} />} title="关系详情" />
          {selectedFlowData ? (
            <FlowDetail flow={selectedFlowData} />
          ) : (
            <div className="eco-empty-detail">
              <Building2 size={24} />
              <p>点击任意连线或表格行查看金额、方向、关系类型和来源说明。</p>
            </div>
          )}
          <div className="eco-source-box">
            <strong>来源说明</strong>
            {sourceLinks.map((source) =>
              source.url.startsWith("http") ? (
                <a href={source.url} target="_blank" rel="noreferrer" key={source.label}>
                  {source.label}
                </a>
              ) : (
                <span key={source.label}>{source.label}</span>
              ),
            )}
            <p>金额按图中标注结构化，TBD 表示图中未量化。FT 链接受访问限制，生产使用前应核对原文和公司公告。</p>
          </div>
        </aside>
      </section>

      <section className="eco-table-section" id="eco-flow-table">
        <div className="eco-table-head">
          <PanelHeading icon={<Table2 size={18} />} title="关系表格" />
          <div className="eco-table-tools">
            <label className="eco-search">
              <Search size={16} />
              <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索公司、金额、关系" />
            </label>
            <select value={sortKey} onChange={(event) => setSortKey(event.target.value as SortKey)}>
              <option value="amount">按金额排序</option>
              <option value="source">按来源公司</option>
              <option value="target">按目标公司</option>
              <option value="relationship">按关系类型</option>
            </select>
          </div>
        </div>

        <div className="eco-table-wrap">
          <table className="eco-flow-table">
            <thead>
              <tr>
                <th>来源</th>
                <th>目标</th>
                <th>关系</th>
                <th>金额</th>
                <th>状态</th>
                <th>说明</th>
              </tr>
            </thead>
            <tbody>
              {tableFlows.map((flow) => {
                const meta = relationshipByKey.get(flow.relationship)!;
                return (
                  <tr
                    key={flow.id}
                    className={selectedFlow === flow.id ? "selected" : ""}
                    onClick={() => {
                      setSelectedFlow(flow.id);
                      setSelectedNode(flow.target);
                    }}
                  >
                    <td>{nodeName(flow.source)}</td>
                    <td>{nodeName(flow.target)}</td>
                    <td>
                      <span className="eco-rel-pill" style={{ borderColor: meta.color, color: meta.color }}>
                        {meta.label}
                      </span>
                    </td>
                    <td>{flow.amountBn ? `$${formatBn(flow.amountBn)} bn` : flow.label}</td>
                    <td>{flow.status ?? "reported"}</td>
                    <td>{flow.note}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}

function MetricTile({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <article className="eco-metric-tile">
      <span>{label}</span>
      <strong>{value}</strong>
      <p>{detail}</p>
    </article>
  );
}

function PanelHeading({ icon, title }: { icon: JSX.Element; title: string }) {
  return (
    <div className="eco-panel-heading">
      {icon}
      <h2>{title}</h2>
    </div>
  );
}

function FlowDetail({ flow }: { flow: EcoFlow }) {
  const meta = relationshipByKey.get(flow.relationship)!;
  return (
    <article className="eco-flow-detail">
      <span className="eco-rel-pill" style={{ borderColor: meta.color, color: meta.color }}>
        {meta.label}
      </span>
      <h3>
        {nodeName(flow.source)} → {nodeName(flow.target)}
      </h3>
      <strong>{flow.amountBn ? `$${formatBn(flow.amountBn)} bn` : flow.label}</strong>
      <p>{flow.note}</p>
      <footer>{flow.sourceNote}</footer>
    </article>
  );
}

function layoutTarget(node: EcoNode, mode: LayoutMode) {
  if (mode === "ecosystem") {
    return {
      x: (node.x / SOURCE_WIDTH) * GRAPH_SIZE,
      y: (node.y / SOURCE_HEIGHT) * GRAPH_SIZE,
    };
  }

  if (mode === "capital") {
    const capitalPositions: Record<string, { x: number; y: number }> = {
      openai: { x: 450, y: 430 },
      microsoft: { x: 260, y: 230 },
      nvidia: { x: 255, y: 625 },
      amazon: { x: 640, y: 230 },
      oracle: { x: 635, y: 625 },
      coreweave: { x: 770, y: 430 },
      lease: { x: 450, y: 780 },
      amd: { x: 125, y: 430 },
      disney: { x: 450, y: 105 },
    };
    return capitalPositions[node.id] ?? { x: 450, y: 430 };
  }

  if (mode === "supply") {
    const columns: Record<EcoNode["kind"], number> = {
      media: 120,
      chip: 250,
      finance: 450,
      "data-center": 610,
      cloud: 760,
      anchor: 450,
    };
    const rows: Record<string, number> = {
      disney: 170,
      amd: 360,
      nvidia: 620,
      lease: 740,
      coreweave: 500,
      oracle: 250,
      microsoft: 430,
      amazon: 620,
      openai: 105,
    };
    return { x: columns[node.kind], y: rows[node.id] ?? 450 };
  }

  const ringPositions: Record<string, { x: number; y: number }> = {
    openai: { x: 450, y: 450 },
    microsoft: { x: 450, y: 110 },
    oracle: { x: 205, y: 205 },
    amazon: { x: 695, y: 205 },
    coreweave: { x: 795, y: 550 },
    lease: { x: 450, y: 790 },
    nvidia: { x: 105, y: 550 },
    amd: { x: 95, y: 360 },
    disney: { x: 260, y: 110 },
  };
  return ringPositions[node.id] ?? { x: 450, y: 450 };
}

function routeLinks(flows: EcoFlow[]): RoutedGraphLink[] {
  const grouped = new Map<string, EcoFlow[]>();

  flows.forEach((flow) => {
    const key = [flow.source, flow.target].sort().join("--");
    grouped.set(key, [...(grouped.get(key) ?? []), flow]);
  });

  return flows.map((flow) => {
    const group = grouped.get([flow.source, flow.target].sort().join("--")) ?? [flow];
    const ordered = [...group].sort((a, b) => {
      const relationshipOrder =
        relationshipMeta.findIndex((item) => item.key === a.relationship) -
        relationshipMeta.findIndex((item) => item.key === b.relationship);
      if (relationshipOrder !== 0) return relationshipOrder;
      return (b.amountBn ?? 0) - (a.amountBn ?? 0);
    });
    const index = ordered.findIndex((item) => item.id === flow.id);
    const centeredIndex = index - (ordered.length - 1) / 2;
    const leaseMultiplier = flow.source === "lease" || flow.target === "lease" ? 1.55 : 1;
    const pairOffset = ordered.length > 1 ? centeredIndex * 52 * leaseMultiplier : relationshipOffset(flow.relationship) * leaseMultiplier;
    const relationshipNudge = ordered.length > 1 ? relationshipOffset(flow.relationship) * 0.18 : 0;

    return {
      ...flow,
      curveOffset: pairOffset + relationshipNudge,
      labelShift: flow.source === "lease" || flow.target === "lease" ? centeredIndex * 20 : centeredIndex * 10,
    };
  });
}

function curvedPath(flow: RoutedGraphLink) {
  const source = flow.source as GraphNode;
  const target = flow.target as GraphNode;
  const sx = source.x ?? 0;
  const sy = source.y ?? 0;
  const tx = target.x ?? 0;
  const ty = target.y ?? 0;
  const dx = tx - sx;
  const dy = ty - sy;
  const dr = Math.sqrt(dx * dx + dy * dy) || 1;
  const offset = flow.curveOffset;
  const mx = (sx + tx) / 2 - (dy / dr) * offset;
  const my = (sy + ty) / 2 + (dx / dr) * offset;
  return `M${sx},${sy} Q${mx},${my} ${tx},${ty}`;
}

function labelPoint(flow: RoutedGraphLink) {
  const source = flow.source as GraphNode;
  const target = flow.target as GraphNode;
  const sx = source.x ?? 0;
  const sy = source.y ?? 0;
  const tx = target.x ?? 0;
  const ty = target.y ?? 0;
  const dx = tx - sx;
  const dy = ty - sy;
  const dr = Math.sqrt(dx * dx + dy * dy) || 1;
  const controlX = (sx + tx) / 2 - (dy / dr) * flow.curveOffset;
  const controlY = (sy + ty) / 2 + (dx / dr) * flow.curveOffset;
  const t = 0.5;
  const x = (1 - t) * (1 - t) * sx + 2 * (1 - t) * t * controlX + t * t * tx;
  const y = (1 - t) * (1 - t) * sy + 2 * (1 - t) * t * controlY + t * t * ty;
  return {
    x: x + (dx / dr) * flow.labelShift,
    y: y + (dy / dr) * flow.labelShift,
  };
}

function relationshipOffset(relationship: EcoRelationship) {
  if (relationship === "customer") return -18;
  if (relationship === "revenueShare") return 18;
  if (relationship === "investor") return 34;
  if (relationship === "repurchase") return -34;
  return 48;
}

function nodeName(id: string) {
  return ecoNodes.find((node) => node.id === id)?.label ?? id;
}

function flowEndpointId(endpoint: unknown) {
  if (endpoint && typeof endpoint === "object" && "id" in endpoint) {
    return String((endpoint as { id: string }).id);
  }
  return String(endpoint);
}

function formatBn(value: number) {
  if (value >= 100) return value.toFixed(0);
  if (value >= 10) return value.toFixed(1).replace(/\.0$/, "");
  return value.toFixed(2).replace(/0$/, "").replace(/\.0$/, "");
}
