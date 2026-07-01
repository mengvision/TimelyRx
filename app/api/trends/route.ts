import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

function formatDoseAmount(amount: number) {
  return Number(amount.toFixed(2));
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const metricId = searchParams.get("metricId");

  const metrics = await prisma.healthMetric.findMany({
    orderBy: { createdAt: "desc" },
  });
  const selectedMetric = metricId
    ? metrics.find((metric) => metric.id === metricId)
    : metrics[0];

  if (!selectedMetric) {
    return NextResponse.json({
      metrics,
      metric: null,
      records: [],
      intervals: [],
    });
  }

  const records = await prisma.metricRecord.findMany({
    where: { metricId: selectedMetric.id },
    include: { metric: true },
    orderBy: { measuredAt: "asc" },
  });

  const intervals = [];
  for (let index = 1; index < records.length; index += 1) {
    const previous = records[index - 1];
    const current = records[index];
    const doses = await prisma.doseRecord.findMany({
      where: {
        takenAt: {
          gt: previous.measuredAt,
          lte: current.measuredAt,
        },
      },
      include: { medication: true },
      orderBy: { takenAt: "asc" },
    });

    const totals = new Map<
      string,
      {
        medicationName: string;
        unit: string;
        color: string;
        amount: number;
      }
    >();

    for (const dose of doses) {
      const key = `${dose.medicationId}:${dose.unit}`;
      const currentTotal = totals.get(key) ?? {
        medicationName: dose.medication.name,
        unit: dose.unit,
        color: dose.medication.color,
        amount: 0,
      };
      currentTotal.amount += dose.amount;
      totals.set(key, currentTotal);
    }

    const doseTotals = Array.from(totals.values()).map((item) => ({
      ...item,
      amount: formatDoseAmount(item.amount),
    }));

    intervals.push({
      from: previous.measuredAt,
      to: current.measuredAt,
      fromValue: previous.value,
      toValue: current.value,
      doseTotals,
      label:
        doseTotals.length > 0
          ? doseTotals.map((dose) => `${dose.medicationName} ${dose.amount}${dose.unit}`).join("；")
          : "无服药记录",
    });
  }

  return NextResponse.json({
    metrics,
    metric: selectedMetric,
    records,
    intervals,
  });
}
