"use client";

import type { ReactNode } from "react";
import { Layer, Rectangle, ResponsiveContainer, Sankey, Tooltip } from "recharts";
import type { SankeyLinkProps, SankeyNodeProps } from "recharts";
import type { FlowNode, FlowRole, R7 } from "@/lib/domain/reports";

// R7 (D-111): a Sankey from income to spending. Colours follow the other charts: income teal, spending
// orange, saved blue, the budget itself neutral. Each band carries the colour of its outer end, faded, and
// every node is labelled with its name and amount, so identity never rests on colour alone.
const FILL: Record<FlowRole, string> = {
  income: "var(--chart-1)",
  shortfall: "var(--chart-plan)",
  budget: "var(--muted-foreground)",
  expense: "var(--chart-2)",
  saved: "var(--chart-3)",
};

type Props = { report: R7; currency: string; locale: string; title: string };

export function MoneyFlowChart({ report, currency, locale, title }: Props): ReactNode {
  const money = (value: number) =>
    new Intl.NumberFormat(locale, { style: "currency", currency, maximumFractionDigits: 0 }).format(value);
  const right = report.nodes.filter((n) => n.role === "expense" || n.role === "saved").length;
  const height = Math.max(360, right * 64 + 60);

  const Node = ({ x, y, width, height: h, index, payload: raw }: SankeyNodeProps) => {
    const payload = raw as unknown as FlowNode;
    const left = payload.role === "income" || payload.role === "shortfall";
    const middle = payload.role === "budget";
    const tx = middle ? x + width / 2 : left ? x - 8 : x + width + 8;
    const anchor = middle ? "middle" : left ? "end" : "start";
    const ty = middle ? y - 22 : y + h / 2 - 2;
    return (
      <Layer key={`node-${index}`}>
        <Rectangle x={x} y={y} width={width} height={Math.max(h, 2)} fill={FILL[payload.role]} radius={3} />
        <text x={tx} y={ty} textAnchor={anchor} fontSize={13} fill="var(--foreground)">
          {payload.name}
        </text>
        <text x={tx} y={ty + 15} textAnchor={anchor} fontSize={12} fill="var(--muted-foreground)">
          {money(Number(payload.amount))}
        </text>
      </Layer>
    );
  };

  const Link = (p: SankeyLinkProps) => {
    const ends = p.payload as unknown as { source: FlowNode; target: FlowNode };
    const outer = ends.target.role === "budget" ? ends.source : ends.target;
    return (
      <path
        key={`link-${p.index}`}
        d={`M${p.sourceX},${p.sourceY} C${p.sourceControlX},${p.sourceY} ${p.targetControlX},${p.targetY} ${p.targetX},${p.targetY}`}
        fill="none"
        stroke={FILL[outer.role]}
        strokeOpacity={0.3}
        strokeWidth={Math.max(p.linkWidth, 1)}
        className="transition-[stroke-opacity] hover:[stroke-opacity:0.55]"
      />
    );
  };

  return (
    <figure role="group" aria-label={title} className="m-0 w-full" data-testid="money-flow">
      <ResponsiveContainer width="100%" height={height}>
        <Sankey
          data={{ nodes: report.nodes, links: report.links }}
          node={Node}
          link={Link}
          nodeWidth={12}
          nodePadding={40}
          iterations={0}
          margin={{ top: 36, bottom: 8, left: 120, right: 130 }}
        >
          <Tooltip
            content={({ payload }) => {
              const item = payload?.[0]?.payload as
                { source?: FlowNode; target?: FlowNode; value?: number; payload?: FlowNode } | undefined;
              if (!item) return null;
              const label =
                item.source && item.target
                  ? `${item.source.name} → ${item.target.name}`
                  : (item.payload?.name ?? "");
              const value = item.value ?? Number(item.payload?.amount ?? 0);
              return (
                <div className="rounded-lg border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md">
                  <p className="font-medium">{label}</p>
                  <p className="tabular-nums">
                    {new Intl.NumberFormat(locale, { style: "currency", currency }).format(value)}
                  </p>
                </div>
              );
            }}
          />
        </Sankey>
      </ResponsiveContainer>
    </figure>
  );
}
