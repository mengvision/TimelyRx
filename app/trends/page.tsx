"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  CartesianGrid,
  LabelList,
  Line,
  LineChart,
  ResponsiveContainer,
  Scatter,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

type HealthMetric = {
  id: string;
  name: string;
  unit: string;
  description: string | null;
};

type MetricRecord = {
  id: string;
  value: number;
  measuredAt: string;
  metric: HealthMetric;
};

type DoseMode = {
  medicationName: string;
  unit: string;
  color: string;
  amount: number;
  count: number;
};

type TrendInterval = {
  from: string;
  to: string;
  doseMode: DoseMode | null;
  label: string;
};

type TrendResponse = {
  metrics: HealthMetric[];
  records: MetricRecord[];
  intervals: TrendInterval[];
};

const metricColors = ["#0891b2", "#16a34a", "#ea580c", "#9333ea", "#dc2626", "#475569", "#0f766e"];

function formatDate(value: string | number) {
  const date = new Date(value);
  return `${date.getMonth() + 1}/${date.getDate()}`;
}

export default function TrendsPage() {
  const [trend, setTrend] = useState<TrendResponse | null>(null);
  const [hiddenMetricIds, setHiddenMetricIds] = useState<string[]>([]);
  const [isLandscape, setIsLandscape] = useState(false);

  async function loadTrend() {
    const response = await fetch("/api/trends");
    setTrend((await response.json()) as TrendResponse);
  }

  useEffect(() => {
    void loadTrend();
  }, []);

  const metrics = trend?.metrics ?? [];
  const visibleMetrics = metrics.filter((metric) => !hiddenMetricIds.includes(metric.id));
  const metricColorById = new Map(metrics.map((metric, index) => [metric.id, metricColors[index % metricColors.length]]));

  const chartData = useMemo(() => {
    const rows = new Map<number, Record<string, number | string>>();

    for (const record of trend?.records ?? []) {
      const x = new Date(record.measuredAt).getTime();
      const row = rows.get(x) ?? { x, date: formatDate(record.measuredAt) };
      row[record.metric.id] = record.value;
      rows.set(x, row);
    }

    return Array.from(rows.values()).sort((a, b) => Number(a.x) - Number(b.x));
  }, [trend?.records]);

  const intervalLabels = useMemo(() => {
    const visibleMetricIds = new Set(visibleMetrics.map((metric) => metric.id));

    return (trend?.intervals ?? []).filter((interval) => interval.label).map((interval) => {
      const fromX = new Date(interval.from).getTime();
      const toX = new Date(interval.to).getTime();
      const yValues = chartData.flatMap((row) =>
        Number(row.x) === fromX || Number(row.x) === toX
          ? Object.entries(row)
              .filter(([key, value]) => visibleMetricIds.has(key) && typeof value === "number")
              .map(([, value]) => Number(value))
          : [],
      );

      return {
        x: (fromX + toX) / 2,
        value: yValues.length > 0 ? Math.max(...yValues) : 0,
        label: interval.label,
      };
    });
  }, [trend?.intervals, chartData, visibleMetrics]);

  function toggleMetric(metricId: string) {
    setHiddenMetricIds((current) =>
      current.includes(metricId) ? current.filter((id) => id !== metricId) : [...current, metricId],
    );
  }

  const shellStyle = isLandscape
    ? {
        height: "100dvw",
        left: "50%",
        position: "fixed" as const,
        top: "50%",
        transform: "translate(-50%, -50%) rotate(90deg)",
        width: "100dvh",
      }
    : undefined;

  return (
    <main className={`${isLandscape ? "fixed inset-0 z-50 overflow-hidden bg-white" : "h-dvh overflow-hidden bg-[#f4f7fb]"} text-slate-950`}>
      <div
        className={`${isLandscape ? "max-w-none p-0" : "max-w-md px-4 pb-4 pt-3"} mx-auto flex h-full w-full flex-col overflow-hidden`}
        style={shellStyle}
      >
        <header className={`${isLandscape ? "hidden" : "block"} shrink-0`}>
          <div className="flex items-center justify-between">
            <Link className="mr-3 flex h-10 w-10 items-center justify-center rounded-full bg-white text-xl font-black text-slate-700 shadow-sm" href="/">
              ‹
            </Link>
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.24em] text-cyan-600">TimelyRx</p>
              <h1 className="mt-1 text-2xl font-black">指标趋势</h1>
            </div>
            <button className="ml-auto rounded-full bg-slate-950 px-4 py-2 text-sm font-black text-white shadow-sm" onClick={() => setIsLandscape(!isLandscape)} type="button">
              {isLandscape ? "退出横屏" : "横屏"}
            </button>
          </div>

          <div className="scroll-area mt-4 flex gap-2 overflow-x-auto pb-1">
            {metrics.map((metric) => {
              const isHidden = hiddenMetricIds.includes(metric.id);
              return (
                <button
                  className={`flex shrink-0 items-center gap-2 rounded-full px-3 py-2 text-sm font-black ${
                    isHidden ? "bg-slate-100 text-slate-400" : "bg-white text-slate-800 shadow-sm"
                  }`}
                  key={metric.id}
                  onClick={() => toggleMetric(metric.id)}
                  type="button"
                >
                  <span
                    className="h-3 w-3 rounded-full"
                    style={{ backgroundColor: isHidden ? "#cbd5e1" : metricColorById.get(metric.id) }}
                  />
                  {metric.name}
                </button>
              );
            })}
          </div>
        </header>

        <section
          className={`relative bg-white ${
            isLandscape
              ? "min-h-0 flex-1 rounded-none p-0 shadow-none"
              : "mt-4 min-h-0 flex-1 rounded-[2rem] p-4 shadow-xl shadow-slate-200/70"
          }`}
        >
          {isLandscape ? (
            <div className="absolute right-2 top-2 z-20 flex gap-1">
              <button
                className="rounded-full bg-slate-950/80 px-2 py-1 text-xs font-black text-white"
                onClick={() => setIsLandscape(false)}
                type="button"
              >
                退出
              </button>
              <Link className="rounded-full bg-white/80 px-2 py-1 text-xs font-black text-slate-700 shadow-sm" href="/">
                ‹
              </Link>
            </div>
          ) : null}

          <div className={`${isLandscape ? "hidden" : "mb-3 flex"} items-end justify-between`}>
            <div>
              <p className="text-xs font-black text-slate-400">多指标同图</p>
              <h2 className="text-lg font-black">点击图例显示 / 隐藏</h2>
            </div>
            <p className="rounded-full bg-cyan-50 px-3 py-1 text-xs font-black text-cyan-700">
              {trend?.records.length ?? 0} 个检查点
            </p>
          </div>

          <div className={`${isLandscape ? "h-full w-full" : "h-[calc(100%-72px)] min-h-80"} relative`}>
            {isLandscape ? (
              <div className="scroll-area absolute left-2 top-2 z-10 flex max-w-[calc(100%-112px)] gap-1 overflow-x-auto rounded-2xl bg-white/75 p-1 shadow-sm backdrop-blur">
                {metrics.map((metric) => {
                  const isHidden = hiddenMetricIds.includes(metric.id);
                  return (
                    <button
                      className={`flex shrink-0 items-center gap-1 rounded-full px-2 py-1 text-[11px] font-black ${
                        isHidden ? "text-slate-400" : "text-slate-800"
                      }`}
                      key={metric.id}
                      onClick={() => toggleMetric(metric.id)}
                      type="button"
                    >
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: isHidden ? "#cbd5e1" : metricColorById.get(metric.id) }}
                      />
                      {metric.name}
                    </button>
                  );
                })}
              </div>
            ) : null}
            {chartData.length > 0 ? (
              <ResponsiveContainer height="100%" width="100%">
                <LineChart data={chartData} margin={isLandscape ? { top: 52, right: 18, bottom: 12, left: -10 } : { top: 34, right: 18, bottom: 10, left: -18 }}>
                  <CartesianGrid stroke="#e2e8f0" strokeDasharray="4 4" />
                  <XAxis dataKey="x" domain={["dataMin", "dataMax"]} tickFormatter={(value) => formatDate(value)} type="number" />
                  <YAxis />
                  <Tooltip
                    formatter={(value, name) => {
                      const metric = metrics.find((item) => item.id === name);
                      return [`${value} ${metric?.unit ?? ""}`, metric?.name ?? String(name)];
                    }}
                    labelFormatter={(value) => formatDate(value as number)}
                  />
                  {visibleMetrics.map((metric) => (
                    <Line
                      connectNulls
                      dataKey={metric.id}
                      dot={{ r: 4 }}
                      key={metric.id}
                      name={metric.id}
                      stroke={metricColorById.get(metric.id)}
                      strokeWidth={3}
                    />
                  ))}
                  <Scatter data={intervalLabels} fill="transparent">
                    <LabelList dataKey="label" fill="#475569" fontSize={11} position="top" />
                  </Scatter>
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center rounded-2xl bg-slate-50 text-sm font-bold text-slate-400">
                添加检查报告后，这里会显示趋势折线图。
              </div>
            )}
          </div>
        </section>

      </div>
    </main>
  );
}
