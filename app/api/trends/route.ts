import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const metrics = await prisma.healthMetric.findMany({
    orderBy: { createdAt: "desc" },
  });

  const records = await prisma.metricRecord.findMany({
    include: { metric: true },
    orderBy: { measuredAt: "asc" },
  });

  const dateKeys = Array.from(new Set(records.map((record) => record.measuredAt.toISOString()))).sort(
    (a, b) => new Date(a).getTime() - new Date(b).getTime(),
  );
  const intervals = [];
  for (let index = 1; index < dateKeys.length; index += 1) {
    const previousDate = new Date(dateKeys[index - 1]);
    const currentDate = new Date(dateKeys[index]);
    const doses = await prisma.doseRecord.findMany({
      where: {
        takenAt: {
          gt: previousDate,
          lte: currentDate,
        },
      },
      include: { medication: true },
      orderBy: { takenAt: "asc" },
    });

    const modes = new Map<
      string,
      {
        medicationName: string;
        unit: string;
        color: string;
        amount: number;
        count: number;
      }
    >();

    for (const dose of doses) {
      const key = `${dose.medicationId}:${dose.amount}:${dose.unit}`;
      const currentMode = modes.get(key) ?? {
        medicationName: dose.medication.name,
        unit: dose.unit,
        color: dose.medication.color,
        amount: dose.amount,
        count: 0,
      };
      currentMode.count += 1;
      modes.set(key, currentMode);
    }

    const doseMode =
      Array.from(modes.values()).sort((a, b) => b.count - a.count || b.amount - a.amount)[0] ?? null;

    intervals.push({
      from: previousDate,
      to: currentDate,
      doseMode,
      label: doseMode ? `${doseMode.medicationName} ${doseMode.amount}${doseMode.unit}` : "",
    });
  }

  return NextResponse.json({
    metrics,
    records,
    intervals,
  });
}
