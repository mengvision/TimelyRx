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

type DoseTotal = {
  medicationName: string;
  unit: string;
  color: string;
  amount: number;
};

type TrendInterval = {
  from: string;
  to: string;
  fromValue: number;
  toValue: number;
  doseTotals: DoseTotal[];
  label: string;
};

type TrendResponse = {
  metrics: HealthMetric[];
  metric: HealthMetric | null;
  records: MetricRecord[];
  intervals: TrendInterval[];
};

function formatDate(value: string | number) {
  const date = new Date(value);
  return `${date.getMonth() + 1}/${date.getDate()}`;
}

export default function TrendsPage() {
  const [trend, setTrend] = useState<TrendResponse | null>(null);
  const [selectedMetricId, setSelectedMetricId] = useState("");

  async function loadTrend(metricId = selectedMetricId) {
    const params = new URLSearchParams();
    if (metricId) {
      params.set("metricId", metricId);
    }

    const response = await fetch(`/api/trends?${params.toString()}`);
    const data = (await response.json()) as TrendResponse;
    setTrend(data);

    if (!selectedMetricId && data.metric) {
      setSelectedMetricId(data.metric.id);
    }
  }

  useEffect(() => {
    void loadTrend();
  }, []);

  useEffect(() => {
    if (selectedMetricId) {
      void loadTrend(selectedMetricId);
    }
  }, [selectedMetricId]);

  const chartData = useMemo(
    () =>
      (trend?.records ?? []).map((record) => ({
        x: new Date(record.measuredAt).getTime(),
        date: formatDate(record.measuredAt),
        value: record.value,
      })),
    [trend?.records],
  );

  const intervalLabels = useMemo(
    () =>
      (trend?.intervals ?? []).map((interval) => ({
        x: (new Date(interval.from).getTime() + new Date(interval.to).getTime()) / 2,
        value: (interval.fromValue + interval.toValue) / 2,
        label: interval.label,
      })),
    [trend?.intervals],
  );

  return (
    <main className="h-dvh overflow-hidden bg-[#f4f7fb] text-slate-950">
      <div className="mx-auto flex h-full w-full max-w-md flex-col overflow-hidden px-4 pb-4 pt-3">
        <header className="shrink-0">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.24em] text-cyan-600">TimelyRx</p>
              <h1 className="mt-1 text-2xl font-black">指标趋势</h1>
            </div>
            <Link className="rounded-full bg-white px-4 py-2 text-sm font-black text-slate-700 shadow-sm" href="/">
              日历
            </Link>
          </div>

          <select
            className="mt-4 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 font-black outline-none"
            onChange={(event) => setSelectedMetricId(event.target.value)}
            value={selectedMetricId}
          >
            {(trend?.metrics ?? []).map((metric) => (
              <option key={metric.id} value={metric.id}>
                {metric.name} ({metric.unit})
              </option>
            ))}
          </select>
        </header>

        <section className="mt-4 shrink-0 rounded-[2rem] bg-white p-4 shadow-xl shadow-slate-200/70">
          <div className="mb-3 flex items-end justify-between">
            <div>
              <p className="text-xs font-black text-slate-400">当前指标</p>
              <h2 className="text-lg font-black">{trend?.metric?.name ?? "暂无指标"}</h2>
            </div>
            <p className="rounded-full bg-cyan-50 px-3 py-1 text-xs font-black text-cyan-700">
              {trend?.records.length ?? 0} 个检查点
            </p>
          </div>

          <div className="h-72">
            {chartData.length > 0 ? (
              <ResponsiveContainer height="100%" width="100%">
                <LineChart data={chartData} margin={{ top: 30, right: 12, bottom: 10, left: -18 }}>
                  <CartesianGrid stroke="#e2e8f0" strokeDasharray="4 4" />
                  <XAxis
                    dataKey="x"
                    domain={["dataMin", "dataMax"]}
                    tickFormatter={(value) => formatDate(value)}
                    type="number"
                  />
                  <YAxis
                    label={{
                      value: trend?.metric?.unit ?? "",
                      angle: -90,
                      position: "insideLeft",
                    }}
                  />
                  <Tooltip
                    formatter={(value) => [`${value} ${trend?.metric?.unit ?? ""}`, trend?.metric?.name ?? "指标"]}
                    labelFormatter={(value) => formatDate(value as number)}
                  />
                  <Line dataKey="value" dot={{ r: 5 }} stroke="#0891b2" strokeWidth={3} />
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

        <section className="mt-4 flex min-h-0 flex-1 flex-col overflow-hidden rounded-[1.75rem] bg-white shadow-lg shadow-slate-200/60">
          <div className="border-b border-slate-100 px-4 py-3">
            <p className="text-xs font-black text-slate-400">两次检查之间</p>
            <h2 className="text-base font-black">服药量汇总</h2>
          </div>
          <div className="scroll-area min-h-0 flex-1 overflow-y-auto px-4 pb-4 pt-3">
            {(trend?.intervals ?? []).length > 0 ? (
              <div className="grid gap-3">
                {trend?.intervals.map((interval) => (
                  <div className="rounded-2xl bg-slate-50 p-4" key={`${interval.from}-${interval.to}`}>
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-black text-slate-950">{formatDate(interval.from)}</span>
                      <span className="font-bold text-slate-400">到</span>
                      <span className="font-black text-slate-950">{formatDate(interval.to)}</span>
                    </div>
                    <div className="mt-3 grid gap-2">
                      {interval.doseTotals.length > 0 ? (
                        interval.doseTotals.map((dose) => (
                          <div className="flex items-center justify-between rounded-xl bg-white px-3 py-2" key={`${interval.from}-${dose.medicationName}-${dose.unit}`}>
                            <span className="flex items-center gap-2 text-sm font-bold">
                              <span className="h-3 w-3 rounded-full" style={{ backgroundColor: dose.color }} />
                              {dose.medicationName}
                            </span>
                            <span className="text-sm font-black text-slate-700">
                              {dose.amount}
                              {dose.unit}
                            </span>
                          </div>
                        ))
                      ) : (
                        <p className="rounded-xl bg-white px-3 py-2 text-sm font-bold text-slate-400">无服药记录</p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex h-32 items-center justify-center rounded-2xl bg-slate-50 text-sm font-bold text-slate-400">
                至少需要两个检查点才能计算区间服药量。
              </div>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
